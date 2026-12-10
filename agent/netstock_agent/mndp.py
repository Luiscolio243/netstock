"""MikroTik Neighbor Discovery Protocol (MNDP, UDP 5678): the same broadcast Winbox uses in its Neighbors tab."""

from __future__ import annotations

import queue
import socket
import struct
import threading
import time
from dataclasses import dataclass

MNDP_PORT = 5678
# Four zero bytes ask every MikroTik on the segment to announce itself right away.
REFRESH_PACKET = b"\x00\x00\x00\x00"

# TLV types used by RouterOS announcements.
TLV_MAC = 1
TLV_IDENTITY = 5
TLV_VERSION = 7
TLV_PLATFORM = 8
TLV_UPTIME = 10
TLV_SOFTWARE_ID = 11
TLV_BOARD = 12
TLV_INTERFACE = 16
TLV_IPV4 = 17


@dataclass
class Neighbor:
    """One MNDP announcement."""

    mac: str
    identity: str = ""
    version: str = ""
    platform: str = ""
    board: str = ""
    interface: str = ""
    ip: str | None = None
    uptime_seconds: int | None = None


def _text(value: bytes) -> str:
    return value.decode("utf-8", errors="ignore").strip("\x00").strip()


def parse_mndp(data: bytes) -> Neighbor | None:
    """Decodes an MNDP packet: a 4-byte header followed by big-endian TLVs (type: u16, length: u16).

    Returns None for packets without a MAC (refresh requests, garbage, other protocols on the port).
    A truncated TLV ends parsing; whatever was read before it is kept.
    """
    if len(data) < 8:
        return None
    fields: dict[str, object] = {}
    i = 4
    while i + 4 <= len(data):
        tlv_type, length = struct.unpack(">HH", data[i : i + 4])
        value = data[i + 4 : i + 4 + length]
        if len(value) < length:
            break
        i += 4 + length
        if tlv_type == TLV_MAC and length == 6:
            fields["mac"] = ":".join(f"{b:02X}" for b in value)
        elif tlv_type == TLV_IDENTITY:
            fields["identity"] = _text(value)
        elif tlv_type == TLV_VERSION:
            fields["version"] = _text(value)
        elif tlv_type == TLV_PLATFORM:
            fields["platform"] = _text(value)
        elif tlv_type == TLV_BOARD:
            fields["board"] = _text(value)
        elif tlv_type == TLV_INTERFACE:
            fields["interface"] = _text(value)
        elif tlv_type == TLV_IPV4 and length == 4:
            fields["ip"] = socket.inet_ntoa(value)
        elif tlv_type == TLV_UPTIME and length == 4:
            # RouterOS sends uptime little-endian, unlike the TLV headers.
            fields["uptime_seconds"] = struct.unpack("<I", value)[0]
    if "mac" not in fields:
        return None
    return Neighbor(**fields)  # type: ignore[arg-type]


class DiscoveryListener(threading.Thread):
    """Listens for MNDP announcements and puts Neighbor objects on a queue. Sends a refresh every few seconds."""

    def __init__(self, out: "queue.Queue[Neighbor]", refresh_every: float = 3.0, port: int = MNDP_PORT):
        super().__init__(name="mndp", daemon=True)
        self.out = out
        self.refresh_every = refresh_every
        self.port = port
        self.stop_event = threading.Event()
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        # Raises OSError if the port is taken (usually Winbox): the caller shows a friendly message.
        self.sock.bind(("", port))
        self.sock.settimeout(1)

    def run(self) -> None:
        last_refresh = 0.0
        while not self.stop_event.is_set():
            if time.monotonic() - last_refresh > self.refresh_every:
                try:
                    self.sock.sendto(REFRESH_PACKET, ("255.255.255.255", self.port))
                except OSError:
                    pass
                last_refresh = time.monotonic()
            try:
                data, addr = self.sock.recvfrom(2048)
            except (socket.timeout, OSError):
                continue
            neighbor = parse_mndp(data)
            if neighbor:
                if not neighbor.ip and addr[0] not in ("0.0.0.0", ""):
                    neighbor.ip = addr[0]
                self.out.put(neighbor)

    def stop(self) -> None:
        self.stop_event.set()
        try:
            self.sock.close()
        except OSError:
            pass
