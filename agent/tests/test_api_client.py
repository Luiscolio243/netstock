import pytest
import requests

from netstock_agent.api_client import ApiClient, PermanentApiError, TransientApiError


class FakeResponse:
    def __init__(self, status, body=None, reason="Reason"):
        self.status_code = status
        self._body = body
        self.reason = reason

    @property
    def ok(self):
        return 200 <= self.status_code < 300

    def json(self):
        if self._body is None:
            raise ValueError("no json")
        return self._body


class FakeSession:
    def __init__(self, result):
        self.result = result
        self.headers = {}
        self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def client(result):
    session = FakeSession(result)
    return ApiClient("http://api.test/api/", "nsk_test", session=session), session


def test_posts_the_report_with_the_agent_key():
    api, session = client(FakeResponse(200, {"action": "created"}))
    assert api.report_device({"serial": "A1"}) == {"action": "created"}
    method, url, kwargs = session.calls[0]
    assert (method, url) == ("POST", "http://api.test/api/agent/devices")
    assert kwargs["json"] == {"serial": "A1"}
    assert session.headers["X-Agent-Key"] == "nsk_test"


@pytest.mark.parametrize("status", [500, 502, 503, 429, 408, 401, 403])
def test_retryable_statuses(status):
    api, _ = client(FakeResponse(status, {"message": "x"}))
    with pytest.raises(TransientApiError) as err:
        api.report_device({})
    assert err.value.status == status


@pytest.mark.parametrize("status", [400, 404, 422])
def test_data_errors_are_permanent_and_keep_the_api_message(status):
    api, _ = client(FakeResponse(status, {"message": "MAC inválida"}))
    with pytest.raises(PermanentApiError, match="MAC inválida"):
        api.report_device({})


def test_connection_errors_are_retryable():
    api, _ = client(requests.ConnectionError("refused"))
    with pytest.raises(TransientApiError, match="sin conexión"):
        api.report_device({})
