import socket
import struct

import pytest

from netstock_agent.mndp import REFRESH_PACKET, parse_mndp


def tlv(tlv_type: int, value: bytes) -> bytes:
    return struct.pack(">HH", tlv_type, len(value)) + value


def packet(*tlvs: bytes) -> bytes:
    # 4-byte header (seq/ttl), then the TLVs.
    return b"\x00\x00\x00\x01" + b"".join(tlvs)


MAC = bytes.fromhex("488F5A010203")


def test_parses_a_full_routeros_announcement():
    data = packet(
        tlv(1, MAC),
        tlv(5, b"LHG-Cliente-123"),
        tlv(7, b"6.49.10 (long-term)"),
        tlv(8, b"MikroTik"),
        tlv(10, struct.pack("<I", 3600)),
        tlv(11, b"ABCD-1234"),
        tlv(12, b"RBLHG-5nD"),
        tlv(16, b"ether1"),
        tlv(17, socket.inet_aton("192.168.88.1")),
    )
    n = parse_mndp(data)
    assert n is not None
    assert n.mac == "48:8F:5A:01:02:03"
    assert n.identity == "LHG-Cliente-123"
    assert n.version == "6.49.10 (long-term)"
    assert n.platform == "MikroTik"
    assert n.board == "RBLHG-5nD"
    assert n.interface == "ether1"
    assert n.ip == "192.168.88.1"
    assert n.uptime_seconds == 3600


def test_works_with_only_the_mac():
    n = parse_mndp(packet(tlv(1, MAC)))
    assert n is not None and n.mac == "48:8F:5A:01:02:03"
    assert n.board == "" and n.ip is None


@pytest.mark.parametrize(
    "data",
    [
        REFRESH_PACKET,  # our own refresh request echoed back by the broadcast
        b"",
        b"\x00\x00\x00\x01" + tlv(5, b"no mac here"),
        packet(tlv(1, b"\x01\x02\x03")),  # MAC with the wrong length
        b"random garbage from another app on 5678",
    ],
)
def test_ignores_packets_without_a_valid_mac(data):
    assert parse_mndp(data) is None


def test_ignores_unknown_tlvs_and_tolerates_truncation():
    data = packet(tlv(1, MAC), tlv(99, b"future field"), tlv(12, b"RB951Ui-2HnD"))
    truncated = data + struct.pack(">HH", 5, 50) + b"short"
    n = parse_mndp(truncated)
    assert n is not None
    assert n.board == "RB951Ui-2HnD"
    assert n.identity == ""


def test_strips_nul_padding_and_bad_utf8():
    n = parse_mndp(packet(tlv(1, MAC), tlv(5, b"Torre\xff Norte\x00")))
    assert n is not None and n.identity == "Torre Norte"
