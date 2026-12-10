from pathlib import Path

from netstock_agent.config import parse_config
from netstock_agent.core import Agent
from netstock_agent.mndp import Neighbor
from netstock_agent.routeros import DeviceReading, ReadResult
from netstock_agent.send_queue import SendOutcome

MAC = "48:8F:5A:01:02:03"


def make_cfg(**overrides):
    raw = {"api_url": "http://api.test/api", "api_key": "nsk_x", "branch": "lmm", "beep": False, **overrides}
    return parse_config(raw, base_dir=Path("."), env={})


class FakeSender:
    def __init__(self, status="sent"):
        self.status = status
        self.reports = []

    def submit(self, payload):
        self.reports.append(payload)
        return SendOutcome(self.status, len(self.reports), response={"action": "created", "device": {}})


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def make_agent(reader, **cfg):
    sender, clock = FakeSender(), Clock()
    agent = Agent(
        make_cfg(**cfg), sender, reader=reader, is_reachable=lambda ip: True, clock=clock, sleep=lambda s: None
    )
    return agent, sender, clock


def ok_reader(serial="HD208A1B2C3"):
    return lambda ip, creds: ReadResult(
        DeviceReading(serial=serial, model="RBLHG-5nD", firmware="6.49.10", identity="LHG-1", mac=MAC)
    )


def unreadable(ip, creds):
    return ReadResult(None, "API (8728) y SSH (22) cerrados")


def lhg(mac=MAC):
    return Neighbor(mac=mac, board="RBLHG-5nD", version="6.48.6", identity="MikroTik", ip="192.168.88.1")


def test_reports_a_readable_device_once_per_session():
    agent, sender, _ = make_agent(ok_reader())
    assert agent.handle(lhg()) == "sent"
    # MNDP keeps announcing it every few seconds.
    assert agent.handle(lhg()) == "duplicate"
    assert agent.handle(lhg()) == "duplicate"

    assert len(sender.reports) == 1
    report = sender.reports[0]
    assert report["serial"] == "HD208A1B2C3"
    assert report["mac"] == MAC
    assert report["model"] == "RBLHG-5nD"
    assert report["firmware"] == "6.49.10"  # from the device, preferred over MNDP's version
    assert report["branch"] == "LMM"
    assert report["status"] == "RECOVERED"
    assert report["detectedAt"]


def test_same_serial_from_another_mac_is_not_sent_twice():
    agent, sender, _ = make_agent(ok_reader())
    agent.handle(lhg())
    assert agent.handle(lhg(mac="48:8F:5A:0A:0B:0C")) == "duplicate"
    assert len(sender.reports) == 1


def test_unreadable_device_is_reported_as_needs_netinstall_with_mndp_data():
    agent, sender, _ = make_agent(unreadable)
    assert agent.handle(lhg()) == "netinstall-sent"
    report = sender.reports[0]
    assert report["serial"] is None
    assert report["status"] == "NEEDS_NETINSTALL"
    assert report["mac"] == MAC
    assert report["model"] == "RBLHG-5nD"
    assert report["firmware"] == "6.48.6"
    assert "cerrados" in report["notes"]


def test_unreadable_device_is_retried_later_and_sent_again_only_when_it_can_be_read():
    readings = [unreadable(None, None)]
    agent, sender, clock = make_agent(lambda ip, creds: readings[-1])

    agent.handle(lhg())
    clock.now += 10
    assert agent.handle(lhg()) == "duplicate"  # too soon to retry

    clock.now += 200
    assert agent.handle(lhg()) == "still-unreadable"  # retried, still unreadable: not re-sent
    assert len(sender.reports) == 1

    clock.now += 200
    readings.append(ok_reader()(None, None))  # after Netinstall it answers
    assert agent.handle(lhg()) == "sent"
    assert sender.reports[-1]["serial"] == "HD208A1B2C3"
    assert sender.reports[-1]["status"] == "RECOVERED"


def test_model_filter_and_ignored_macs():
    agent, sender, _ = make_agent(ok_reader(), ignore_macs=["aa:bb:cc:dd:ee:ff"])
    assert agent.handle(Neighbor(mac="11:22:33:44:55:66", board="RB4011iGS+")) == "filtered"
    assert agent.handle(Neighbor(mac="AA:BB:CC:DD:EE:FF", board="RBLHG-5nD")) == "ignored"
    assert sender.reports == []


def test_fallback_ip_device_uses_the_mac_read_from_the_device():
    agent, sender, _ = make_agent(ok_reader())
    assert agent.handle(Neighbor(mac="ip:192.168.88.1", ip="192.168.88.1")) == "sent"
    assert sender.reports[0]["mac"] == MAC

    agent.forget("ip:192.168.88.1")  # unplugged; the next device on the default IP is read again
    agent2_reader = ok_reader("HD999")
    agent.reader = agent2_reader
    assert agent.handle(Neighbor(mac="ip:192.168.88.1", ip="192.168.88.1")) == "sent"


def test_queued_reports_still_count_as_handled():
    agent, sender, _ = make_agent(ok_reader())
    sender.status = "queued"
    assert agent.handle(lhg()) == "queued"
    assert agent.handle(lhg()) == "duplicate"


def test_interactive_mode_can_take_a_manual_serial():
    answers = iter(["m", "hd777"])
    agent, sender, _ = make_agent(unreadable)
    agent.prompt = lambda _msg: next(answers)
    assert agent.handle(lhg()) == "sent"
    assert sender.reports[0]["serial"] == "HD777"
    assert sender.reports[0]["notes"] == "Serial capturado a mano en el agente"
