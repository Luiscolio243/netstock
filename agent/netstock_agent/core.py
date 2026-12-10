"""What to do with each discovered device: filter, de-duplicate, read it, and report it."""

from __future__ import annotations

import datetime as dt
import time
from dataclasses import dataclass
from typing import Any, Callable, Iterable, Protocol

from . import network
from .config import Config
from .console import beep, say
from .mndp import Neighbor
from .routeros import DeviceReading, ReadResult, read_device
from .send_queue import SendOutcome

# Neighbors made up from a fallback IP (discovery off on the device) have no MAC from MNDP.
PSEUDO_MAC_PREFIX = "ip:"


class Submitter(Protocol):
    def submit(self, payload: dict[str, Any]) -> SendOutcome: ...


class ExcelSink(Protocol):
    def append(self, serial: str, branch: str) -> int | None: ...


@dataclass
class Seen:
    serial: str | None
    at: float
    filtered: bool = False


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def device_label(neighbor: Neighbor, reading: DeviceReading | None = None) -> str:
    return (reading.model if reading and reading.model else None) or neighbor.board or neighbor.platform or "equipo"


def build_report(
    neighbor: Neighbor, reading: DeviceReading | None, cfg: Config, error: str = "", manual_serial: str | None = None
) -> dict[str, Any] | None:
    """Payload for POST /api/agent/devices. None when there is no real MAC to identify the device."""
    mac = neighbor.mac if not neighbor.mac.startswith(PSEUDO_MAC_PREFIX) else (reading.mac if reading else None)
    if not mac:
        return None
    serial = (reading.serial if reading else None) or manual_serial
    report: dict[str, Any] = {
        "serial": serial.strip().upper() if serial else None,
        "mac": mac,
        "model": device_label(neighbor, reading) if (reading or neighbor.board or neighbor.platform) else "MikroTik",
        "firmware": (reading.firmware if reading else None) or neighbor.version or None,
        "identity": (reading.identity if reading else None) or neighbor.identity or None,
        "branch": cfg.branch,
        "status": cfg.status_ok if serial else cfg.status_unreadable,
        "detectedAt": now_iso(),
    }
    if manual_serial:
        report["notes"] = "Serial capturado a mano en el agente"
    elif not serial:
        report["notes"] = f"No se pudo leer por API/SSH: {error}"[:500] if error else "No se pudo leer por API/SSH"
    return report


class Agent:
    def __init__(
        self,
        cfg: Config,
        sender: Submitter,
        excel: ExcelSink | None = None,
        reader: Callable[[str, Iterable[tuple[str, str]]], ReadResult] = read_device,
        is_reachable: Callable[[str], bool] = network.reachable,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        prompt: Callable[[str], str] | None = None,
    ):
        self.cfg = cfg
        self.sender = sender
        self.excel = excel
        self.reader = reader
        self.is_reachable = is_reachable
        self.clock = clock
        self.sleep = sleep
        # Only set in --interactive mode: asks for a password or a manual serial when reading fails.
        self.prompt = prompt
        self.credentials = list(cfg.credentials)
        self.seen: dict[str, Seen] = {}
        self.serials_sent: set[str] = set()

    # ---------- per neighbor ----------

    def handle(self, neighbor: Neighbor) -> str:
        """Processes one MNDP announcement. Returns what happened (used by tests and the summary)."""
        mac = neighbor.mac.upper()
        if mac in self.cfg.ignore_macs:
            return "ignored"
        previous = self.seen.get(mac)
        if previous and (previous.serial or previous.filtered):
            return "duplicate"
        if previous and self.clock() - previous.at < self.cfg.retry_unreadable_after_seconds:
            return "duplicate"

        flt = self.cfg.model_filter
        if flt and neighbor.board and flt.lower() not in neighbor.board.lower():
            self.seen[mac] = Seen(None, self.clock(), filtered=True)
            say(f"   Ignorado {neighbor.board} ({mac}): no coincide con el filtro '{flt}'")
            return "filtered"

        if not previous:
            say(
                f"-> Detectado {device_label(neighbor)} - MAC {mac} - IP {neighbor.ip or '(sin IP)'}"
                + (f" [{neighbor.identity}]" if neighbor.identity else "")
            )
        result = self._read(neighbor)
        reading = result.reading

        manual_serial = None
        if not reading and self.prompt:
            reading, manual_serial = self._ask(neighbor, result)

        if reading and reading.serial:
            serial = reading.serial.strip().upper()
            if serial in self.serials_sent:
                self.seen[mac] = Seen(serial, self.clock())
                say(f"   SN {serial} ya se envió en esta sesión, no lo repito.")
                return "duplicate"

        if previous and not (reading or manual_serial):
            # Already reported as unreadable in this session; do not send it again.
            self.seen[mac] = Seen(None, self.clock())
            return "still-unreadable"

        report = build_report(neighbor, reading, self.cfg, result.error, manual_serial)
        if report is None:
            say("   [!] No tengo la MAC del equipo (llegó por IP de respaldo y no se pudo leer); no se puede registrar.")
            self.seen[mac] = Seen(None, self.clock())
            beep(False)
            return "no-mac"

        outcome = self.sender.submit(report)
        self.seen[mac] = Seen(report["serial"], self.clock())
        if report["serial"]:
            self.serials_sent.add(report["serial"])
        self._print_outcome(neighbor, reading, report, outcome, result.error)
        if self.excel and report["serial"]:
            row = self.excel.append(report["serial"], self.cfg.branch)
            if row:
                say(f"   Excel: fila {row}")
        return outcome.status if report["serial"] else f"netinstall-{outcome.status}"

    def forget(self, mac: str) -> None:
        """Drops a device from the session memory, e.g. a fallback-IP device that was unplugged."""
        self.seen.pop(mac.upper(), None)

    # ---------- helpers ----------

    def _resolve_ip(self, neighbor: Neighbor) -> tuple[str | None, str | None, bool]:
        """Returns (ip to use, temporary PC address to remove afterwards, whether the ip answered).

        Each reachability check can take a few seconds on a dead address, so every one is done once.
        """
        ip, temporary = neighbor.ip, None
        ok = bool(ip) and self.is_reachable(ip)  # type: ignore[arg-type]
        if ip and not ok:
            temporary = network.add_temporary_ip(ip, self.cfg.interface)
            ok = temporary is not None and self.is_reachable(ip)
        if not ok:
            alt = next((a for a in self.cfg.fallback_ips if a != ip and self.is_reachable(a)), None)
            if alt:
                ip, ok = alt, True
        return ip, temporary, ok

    def _read(self, neighbor: Neighbor) -> ReadResult:
        ip, temporary, ok = self._resolve_ip(neighbor)
        try:
            result = ReadResult(None, "sin IP alcanzable")
            for attempt in range(self.cfg.read_attempts):
                if attempt:
                    # Right after boot RouterOS may announce itself before the API is up.
                    self.sleep(self.cfg.read_retry_seconds)
                    ok = bool(ip) and self.is_reachable(ip)  # type: ignore[arg-type]
                if ok and ip:
                    result = self.reader(ip, self.credentials)
                    if result.reading:
                        return result
            return result
        finally:
            network.remove_temporary_ip(temporary, self.cfg.interface)

    def _ask(self, neighbor: Neighbor, result: ReadResult) -> tuple[DeviceReading | None, str | None]:
        assert self.prompt
        beep(False)
        while True:
            say(f"   [!] No pude leer el equipo ({result.error}).")
            answer = self.prompt(
                "   Escribe la contraseña para reintentar, 'm' para capturar el serial a mano,\n"
                "   o Enter para enviarlo como 'Requiere Netinstall': "
            ).strip()
            if answer == "":
                return None, None
            if answer.lower() == "m":
                serial = self.prompt("   Número de serie: ").strip().upper()
                return None, serial or None
            self.credentials.insert(0, ("admin", answer))
            result = self._read(neighbor)
            if result.reading:
                return result.reading, None

    def _print_outcome(
        self,
        neighbor: Neighbor,
        reading: DeviceReading | None,
        report: dict[str, Any],
        outcome: SendOutcome,
        read_error: str,
    ) -> None:
        response = outcome.response or {}
        device = response.get("device") or {}
        name = (device.get("model") or {}).get("name") or device_label(neighbor, reading)
        if report["serial"]:
            what = f"Detectado {name} - SN {report['serial']}"
        else:
            what = f"Requiere Netinstall: {name} - MAC {report['mac']} ({read_error or 'sin lectura'})"

        if outcome.status == "sent":
            action = "nuevo" if response.get("action") == "created" else "actualizado"
            extra = " · modelo agregado al catálogo" if response.get("modelCreated") else ""
            say(f"   {what} - enviado OK ({action}{extra})")
            beep(bool(report["serial"]))
        elif outcome.status == "queued":
            say(f"   {what} - sin conexión con la API, guardado en cola ({outcome.error})")
            beep(False)
        else:
            say(f"   {what} - RECHAZADO por la API: {outcome.error}")
            beep(False)
        say("   Conecta el siguiente.")
