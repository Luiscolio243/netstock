from netstock_agent.routeros import (
    DeviceReading,
    parse_first_ethernet_mac,
    parse_identity,
    parse_resource_version,
    parse_routerboard_print,
    read_device,
)

ROUTERBOARD = """
       routerboard: yes
             model: RBLHG-5nD
     serial-number: HD208A1B2C3
     firmware-type: qca9531L
  factory-firmware: 6.42.3
  current-firmware: 6.49.10
"""

RESOURCE = """
                   uptime: 1h2m
                  version: 6.49.10 (long-term)
               build-time: Sep/06/2023 10:17:13
               board-name: LHG 5
"""


def test_parses_cli_output():
    assert parse_routerboard_print(ROUTERBOARD) == ("HD208A1B2C3", "RBLHG-5nD")
    assert parse_resource_version(RESOURCE) == "6.49.10 (long-term)"
    assert parse_identity("  name: Torre Norte\n") == "Torre Norte"
    assert parse_first_ethernet_mac(' 0  R name="ether1" mac-address=48:8f:5a:01:02:03 orig-mac') == (
        "48:8F:5A:01:02:03"
    )
    assert parse_routerboard_print("routerboard: no") == (None, None)


def test_tries_api_then_ssh_and_each_credential():
    calls = []

    def api(ip, user, pw):
        calls.append(("api", user, pw))
        raise ConnectionError("invalid user name or password")

    def ssh(ip, user, pw):
        calls.append(("ssh", user, pw))
        if pw == "good":
            return DeviceReading(serial="HD1", model="RBLHG-5nD")
        raise ConnectionError("auth failed")

    result = read_device("10.0.0.1", [("admin", ""), ("admin", "good")], api, ssh, lambda ip, port: True)
    assert result.reading and result.reading.serial == "HD1"
    assert calls == [("api", "admin", ""), ("ssh", "admin", ""), ("api", "admin", "good"), ("ssh", "admin", "good")]


def test_reports_closed_ports():
    result = read_device("10.0.0.1", [("admin", "")], is_open=lambda ip, port: False)
    assert result.reading is None
    assert "cerrados" in result.error
