"""Loads agent/config.yaml. Secrets live only there (or in NETSTOCK_AGENT_KEY), never in code."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

STATUSES = {"RECOVERED", "DAMAGED", "NO_POWER", "NEEDS_NETINSTALL", "E_WASTE"}


class ConfigError(Exception):
    pass


@dataclass
class ExcelConfig:
    path: Path
    sheet: str = "LHG"
    first_row: int = 4
    status_initial: str = "Reciclaje electronico"
    status_final: str = "Recuperado"


@dataclass
class Config:
    api_url: str
    api_key: str
    branch: str
    credentials: list[tuple[str, str]]
    verify_tls: bool | str = True
    model_filter: str = "LHG"
    ignore_macs: set[str] = field(default_factory=set)
    fallback_ips: list[str] = field(default_factory=lambda: ["192.168.88.1"])
    interface: str = "Ethernet"
    status_ok: str = "RECOVERED"
    status_unreadable: str = "NEEDS_NETINSTALL"
    read_attempts: int = 3
    read_retry_seconds: float = 5
    retry_unreadable_after_seconds: float = 120
    queue_file: Path = Path("queue.db")
    excel: ExcelConfig | None = None
    beep: bool = True


def load_config(path: str | Path) -> Config:
    path = Path(path)
    if not path.exists():
        raise ConfigError(
            f"No existe {path}. Copia config.example.yaml como config.yaml y llena la URL de la API y la API key."
        )
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError as exc:
        raise ConfigError(f"{path.name} tiene un error de formato: {exc}") from exc
    if not isinstance(raw, dict):
        raise ConfigError(f"{path.name} debe ser un mapa de claves (clave: valor)")
    return parse_config(raw, base_dir=path.parent)


def parse_config(raw: dict[str, Any], base_dir: Path, env: dict[str, str] | None = None) -> Config:
    env = os.environ if env is None else env
    problems: list[str] = []

    def text(key: str, default: str = "") -> str:
        value = raw.get(key, default)
        return "" if value is None else str(value).strip()

    api_url = text("api_url")
    if not api_url.startswith(("http://", "https://")):
        problems.append("api_url debe empezar con http:// o https:// (ej. http://192.168.1.10:8088/api)")

    api_key = env.get("NETSTOCK_AGENT_KEY", "").strip() or text("api_key")
    if not api_key.startswith("nsk_"):
        problems.append("api_key vacía o inválida: créala en NetStock > Admin > Agentes (empieza con nsk_)")

    branch = text("branch").upper()
    if not branch:
        problems.append("branch: pon el código de la sucursal (ej. LMM)")

    credentials: list[tuple[str, str]] = []
    for item in raw.get("credentials") or []:
        if not isinstance(item, dict) or not item.get("user"):
            problems.append("credentials: cada entrada necesita user (y password, puede ir vacía)")
            continue
        credentials.append((str(item["user"]), "" if item.get("password") is None else str(item["password"])))
    if not credentials:
        credentials = [("admin", "")]

    status_ok = text("status_ok", "RECOVERED").upper()
    status_unreadable = text("status_unreadable", "NEEDS_NETINSTALL").upper()
    for key, value in (("status_ok", status_ok), ("status_unreadable", status_unreadable)):
        if value not in STATUSES:
            problems.append(f"{key} debe ser uno de: {', '.join(sorted(STATUSES))}")

    verify = raw.get("verify_tls", True)
    if isinstance(verify, str):
        verify = str((base_dir / verify).resolve())

    excel = None
    excel_raw = raw.get("excel") or {}
    if excel_raw.get("path"):
        excel = ExcelConfig(
            path=(base_dir / str(excel_raw["path"])).resolve(),
            sheet=str(excel_raw.get("sheet", "LHG")),
            first_row=int(excel_raw.get("first_row", 4)),
            status_initial=str(excel_raw.get("status_initial", "Reciclaje electronico")),
            status_final=str(excel_raw.get("status_final", "Recuperado")),
        )

    if problems:
        raise ConfigError("Revisa config.yaml:\n  - " + "\n  - ".join(problems))

    return Config(
        api_url=api_url.rstrip("/"),
        api_key=api_key,
        branch=branch,
        credentials=credentials,
        verify_tls=verify,
        model_filter=text("model_filter", "LHG"),
        ignore_macs={str(m).upper() for m in raw.get("ignore_macs") or []},
        fallback_ips=[str(ip) for ip in raw.get("fallback_ips", ["192.168.88.1"]) or []],
        interface=text("interface", "Ethernet"),
        status_ok=status_ok,
        status_unreadable=status_unreadable,
        read_attempts=max(1, int(raw.get("read_attempts", 3))),
        read_retry_seconds=float(raw.get("read_retry_seconds", 5)),
        retry_unreadable_after_seconds=float(raw.get("retry_unreadable_after_seconds", 120)),
        queue_file=(base_dir / text("queue_file", "queue.db")).resolve(),
        excel=excel,
        beep=bool(raw.get("beep", True)),
    )
