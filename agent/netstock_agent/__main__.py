"""Entry point: python -m netstock_agent [--config config.yaml] [--excel] [--interactive] [--retry-failed]."""

from __future__ import annotations

import argparse
import queue
import sys
import threading
import time
from pathlib import Path

from . import __version__, console, network
from .api_client import ApiClient, ApiError
from .config import ConfigError, load_config
from .console import say
from .core import PSEUDO_MAC_PREFIX, Agent
from .mndp import DiscoveryListener, Neighbor
from .send_queue import FAILED, SendOutcome, Sender, SendQueue, QueuedReport

AGENT_DIR = Path(__file__).resolve().parent.parent
FLUSH_EVERY_SECONDS = 15
FALLBACK_CHECK_SECONDS = 5


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="netstock_agent", description="Agente MikroTik de NetStock")
    parser.add_argument("--config", default=str(AGENT_DIR / "config.yaml"), help="ruta de config.yaml")
    parser.add_argument("--excel", action="store_true", help="también escribir al Excel viejo (excel.path)")
    parser.add_argument("--interactive", action="store_true", help="preguntar contraseña o serial si no se lee")
    parser.add_argument("--retry-failed", action="store_true", help="reintentar reportes rechazados antes")
    return parser.parse_args(argv)


def resend_loop(sender: Sender, stop: threading.Event) -> None:
    def show(item: QueuedReport, outcome: SendOutcome) -> None:
        label = item.payload.get("serial") or f"MAC {item.payload.get('mac')}"
        if outcome.status == "sent":
            say(f"[cola] Reenviado {label} - enviado OK")
        elif outcome.status == "failed":
            say(f"[cola] {label} RECHAZADO por la API: {outcome.error}")

    while not stop.wait(FLUSH_EVERY_SECONDS):
        try:
            sender.flush(show)
        except Exception as exc:  # never let the resend thread die
            say(f"[cola] Error al reenviar: {exc}")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        cfg = load_config(args.config)
    except ConfigError as exc:
        print(f"[!] {exc}")
        return 2
    console.beep_enabled = cfg.beep

    excel = None
    if args.excel:
        if not cfg.excel:
            print("[!] --excel necesita la sección excel.path en config.yaml")
            return 2
        from .excel import ExcelWriter

        try:
            excel = ExcelWriter(cfg.excel)
        except FileNotFoundError as exc:
            print(f"[!] {exc}")
            return 2

    send_queue = SendQueue(str(cfg.queue_file))
    send_queue.release_in_flight()
    send_queue.purge_sent(older_than_days=30)
    if args.retry_failed:
        print(f"Reintentando {send_queue.requeue_failed()} reportes rechazados antes.")
    client = ApiClient(cfg.api_url, cfg.api_key, verify=cfg.verify_tls)
    sender = Sender(send_queue, client)

    print("=" * 64)
    print(f" NetStock - agente MikroTik v{__version__}   sucursal {cfg.branch}")
    print(f" API: {cfg.api_url}" + ("   + Excel" if excel else ""))
    print("=" * 64)
    try:
        info = client.ping()
        say(f"API OK (key: {info.get('agent')})")
    except ApiError as exc:
        say(f"[!] API no disponible ({exc}). Los equipos se guardan en cola y se reenvían solos.")
    pending, failed = send_queue.count(), send_queue.count(FAILED)
    if pending:
        say(f"Hay {pending} reporte(s) en cola; se reenvían en segundo plano.")
    if failed:
        say(f"[!] {failed} reporte(s) rechazados por la API. Revisa y usa --retry-failed.")
    if cfg.interface and network.IS_WINDOWS and not network.is_admin():
        say("(Nota: sin permisos de Administrador no puedo agregar IP temporal si un equipo trae IP de otra red.)")

    neighbors: queue.Queue[Neighbor] = queue.Queue()
    try:
        listener = DiscoveryListener(neighbors)
    except OSError:
        print("[!] No pude abrir el puerto UDP 5678. ¿Tienes Winbox abierto? Ciérralo y vuelve a intentar.")
        return 1
    listener.start()
    stop = threading.Event()
    threading.Thread(target=resend_loop, args=(sender, stop), name="resend", daemon=True).start()

    agent = Agent(cfg, sender, excel=excel, prompt=input if args.interactive else None)
    say(f"Esperando equipos... (filtro: {cfg.model_filter or 'todos'}; Ctrl+C para salir)")
    last_fallback = 0.0
    try:
        while True:
            try:
                neighbor = neighbors.get(timeout=1)
            except queue.Empty:
                neighbor = None
                # Discovery may be off on the device: try the default MikroTik address now and then.
                if time.monotonic() - last_fallback > FALLBACK_CHECK_SECONDS:
                    last_fallback = time.monotonic()
                    ip = None
                    for candidate in cfg.fallback_ips:
                        if network.reachable(candidate):
                            ip = ip or candidate
                        else:
                            # Unplugged: the next device on this default IP must be read again.
                            agent.forget(f"{PSEUDO_MAC_PREFIX}{candidate}")
                    if ip:
                        neighbor = Neighbor(mac=f"{PSEUDO_MAC_PREFIX}{ip}", ip=ip)
                if neighbor is None:
                    continue
            agent.handle(neighbor)
    except KeyboardInterrupt:
        print()
        say("Saliendo...")
    finally:
        stop.set()
        listener.stop()
        try:
            sender.flush()
        except Exception:
            pass
        left = send_queue.count()
        if left:
            say(f"Quedan {left} reporte(s) en cola: se envían la próxima vez que abras el agente.")
        send_queue.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
