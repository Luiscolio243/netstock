"""Reads serial, model, RouterOS version, identity and MAC from a MikroTik over the API (8728) or SSH (22)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable, Iterable

from .network import API_PORT, SSH_PORT, port_open


@dataclass
class DeviceReading:
    serial: str | None = None
    model: str | None = None
    firmware: str | None = None
    identity: str | None = None
    mac: str | None = None


@dataclass
class ReadResult:
    reading: DeviceReading | None
    error: str = ""
    attempts: list[str] = field(default_factory=list)


# ---------- text parsing (SSH output), kept pure for tests ----------

def _value(text: str, key: str) -> str | None:
    match = re.search(rf"^\s*{re.escape(key)}:\s*(.+?)\s*$", text, re.MULTILINE)
    return match.group(1).strip() if match else None


def parse_routerboard_print(text: str) -> tuple[str | None, str | None]:
    """'/system routerboard print' -> (serial, model)."""
    return _value(text, "serial-number"), _value(text, "model")


def parse_resource_version(text: str) -> str | None:
    """'/system resource print' -> RouterOS version, e.g. '6.49.10 (long-term)'."""
    return _value(text, "version")


def parse_identity(text: str) -> str | None:
    """'/system identity print' -> identity name."""
    return _value(text, "name")


def parse_first_ethernet_mac(text: str) -> str | None:
    """'/interface ethernet print terse' -> first mac-address."""
    match = re.search(r"mac-address=([0-9A-Fa-f:]{17})", text)
    return match.group(1).upper() if match else None


# ---------- transports ----------

def read_by_api(ip: str, user: str, password: str) -> DeviceReading:
    import librouteros
    from librouteros.login import plain, token

    try:
        api = librouteros.connect(host=ip, username=user, password=password, port=API_PORT,
                                  timeout=5, login_method=plain)
    except Exception:
        # RouterOS older than 6.43 only accepts the old challenge login.
        api = librouteros.connect(host=ip, username=user, password=password, port=API_PORT,
                                  timeout=5, login_method=token)
    try:
        routerboard = next(iter(api.path("system", "routerboard")), {})
        resource = next(iter(api.path("system", "resource")), {})
        identity = next(iter(api.path("system", "identity")), {})
        ethernet = next(iter(api.path("interface", "ethernet")), {})
        return DeviceReading(
            serial=routerboard.get("serial-number"),
            model=routerboard.get("model") or resource.get("board-name"),
            firmware=resource.get("version"),
            identity=identity.get("name"),
            mac=(ethernet.get("mac-address") or "").upper() or None,
        )
    finally:
        api.close()


def read_by_ssh(ip: str, user: str, password: str) -> DeviceReading:
    import paramiko

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(ip, username=user, password=password, timeout=6, look_for_keys=False,
                   allow_agent=False, banner_timeout=10, auth_timeout=10)

    def run(command: str) -> str:
        _, out, _ = client.exec_command(command, timeout=10)
        return out.read().decode(errors="ignore")

    try:
        serial, model = parse_routerboard_print(run("/system routerboard print"))
        return DeviceReading(
            serial=serial,
            model=model,
            firmware=parse_resource_version(run("/system resource print")),
            identity=parse_identity(run("/system identity print")),
            mac=parse_first_ethernet_mac(run("/interface ethernet print terse")),
        )
    finally:
        client.close()


Reader = Callable[[str, str, str], DeviceReading]


def read_device(
    ip: str,
    credentials: Iterable[tuple[str, str]],
    api_reader: Reader = read_by_api,
    ssh_reader: Reader = read_by_ssh,
    is_open: Callable[[str, int], bool] = port_open,
) -> ReadResult:
    """Tries every credential over API, then SSH. Returns the first reading that has a serial."""
    api_ok, ssh_ok = is_open(ip, API_PORT), is_open(ip, SSH_PORT)
    if not (api_ok or ssh_ok):
        return ReadResult(None, "API (8728) y SSH (22) cerrados")
    attempts: list[str] = []
    last_error = ""
    for user, password in credentials:
        for method, available, reader in (("api", api_ok, api_reader), ("ssh", ssh_ok, ssh_reader)):
            if not available:
                continue
            try:
                reading = reader(ip, user, password)
                if reading.serial:
                    return ReadResult(reading, "", attempts)
                last_error = f"{method}: el equipo no reportó serial"
            except Exception as exc:  # librouteros / paramiko raise many types
                last_error = f"{method} ({user}): {exc}"
            attempts.append(last_error)
    return ReadResult(None, last_error or "sin credenciales configuradas", attempts)
