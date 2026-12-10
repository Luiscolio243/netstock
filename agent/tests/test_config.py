from pathlib import Path

import pytest

from netstock_agent.config import ConfigError, parse_config


def test_requires_url_key_and_branch_with_clear_messages():
    with pytest.raises(ConfigError) as err:
        parse_config({"api_url": "localhost", "api_key": ""}, base_dir=Path("."), env={})
    message = str(err.value)
    assert "api_url" in message and "api_key" in message and "branch" in message


def test_key_can_come_from_the_environment_and_defaults_apply():
    cfg = parse_config(
        {"api_url": "http://x/api/", "branch": "lmm"}, base_dir=Path("."), env={"NETSTOCK_AGENT_KEY": "nsk_env"}
    )
    assert cfg.api_key == "nsk_env"
    assert cfg.api_url == "http://x/api"
    assert cfg.branch == "LMM"
    assert cfg.credentials == [("admin", "")]
    assert cfg.model_filter == "LHG"
    assert cfg.status_unreadable == "NEEDS_NETINSTALL"


def test_rejects_unknown_statuses():
    with pytest.raises(ConfigError, match="status_ok"):
        parse_config(
            {"api_url": "http://x", "api_key": "nsk_a", "branch": "LMM", "status_ok": "RECUPERADO"},
            base_dir=Path("."),
            env={},
        )


def test_the_example_config_is_valid():
    from netstock_agent.config import load_config

    example = Path(__file__).resolve().parent.parent / "config.example.yaml"
    import os

    os.environ["NETSTOCK_AGENT_KEY"] = "nsk_from_env"
    try:
        cfg = load_config(example)
    finally:
        del os.environ["NETSTOCK_AGENT_KEY"]
    assert cfg.branch == "LMM"
    assert cfg.excel is not None and cfg.excel.sheet == "LHG"
