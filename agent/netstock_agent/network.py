"""Reachability checks and the temporary /30 address trick for devices that come with an IP from another network."""

from __future__ import annotations

import ctypes
import os
import socket
import struct
import subprocess
import time

IS_WINDOWS = os.name == "nt"
API_PORT = 8728
SSH_PORT = 22


def port_open(ip: str, port: int, timeout: float = 1.5) -> bool:
    try:
        with socket.create_connection((ip, port), timeout=timeout):
            return True
    except OSError:
        return False


def reachable(ip: str) -> bool:
    return port_open(ip, API_PORT) or port_open(ip, SSH_PORT)


def is_admin() -> bool:
    try:
        return IS_WINDOWS and ctypes.windll.shell32.IsUserAnAdmin() != 0  # type: ignore[attr-defined]
    except Exception:
        return False


def neighbor_address(device_ip: str) -> str:
    """The other usable host of the device's /30, e.g. 10.0.0.1 -> 10.0.0.2."""
    value = struct.unpack(">I", socket.inet_aton(device_ip))[0]
    return socket.inet_ntoa(struct.pack(">I", value ^ 3))


def add_temporary_ip(device_ip: str, interface: str) -> str | None:
    """Adds a neighbor /30 address to the PC so a device from another network can be reached. Needs admin."""
    if not (IS_WINDOWS and interface and is_admin()):
        return None
    mine = neighbor_address(device_ip)
    result = subprocess.run(
        ["netsh", "interface", "ipv4", "add", "address", f"name={interface}",
         f"address={mine}", "mask=255.255.255.252", "store=active"],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print(f"    [!] No pude agregar IP temporal: {(result.stdout + result.stderr).strip()}")
        return None
    time.sleep(3)
    return mine


def remove_temporary_ip(address: str | None, interface: str) -> None:
    if address:
        subprocess.run(
            ["netsh", "interface", "ipv4", "delete", "address", f"name={interface}", f"address={address}"],
            capture_output=True,
        )
