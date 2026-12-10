import pytest

from netstock_agent.api_client import PermanentApiError, TransientApiError
from netstock_agent.send_queue import FAILED, IN_FLIGHT_HOLD, PENDING, SENT, Sender, SendQueue


class Clock:
    def __init__(self):
        self.now = 1_000_000.0

    def __call__(self):
        return self.now


class FakeApi:
    """Fails with the queued errors in order, then succeeds."""

    def __init__(self, *errors):
        self.errors = list(errors)
        self.calls = []

    def report_device(self, payload):
        self.calls.append(payload)
        if self.errors:
            raise self.errors.pop(0)
        return {"action": "created", "device": {"serial": payload["serial"]}}


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def q(clock, tmp_path):
    queue = SendQueue(str(tmp_path / "queue.db"), clock=clock)
    yield queue
    queue.close()


def report(serial):
    return {"serial": serial, "mac": "48:8F:5A:01:02:03"}


def test_sends_right_away_when_the_api_answers(q):
    api = FakeApi()
    outcome = Sender(q, api).submit(report("A1"))
    assert outcome.status == "sent"
    assert outcome.response["action"] == "created"
    assert q.count(PENDING) == 0 and q.count(SENT) == 1


def test_keeps_the_report_when_the_api_is_down_and_resends_later(q, clock):
    api = FakeApi(TransientApiError("sin conexión"))
    sender = Sender(q, api)

    outcome = sender.submit(report("A1"))
    assert outcome.status == "queued"
    assert q.count(PENDING) == 1

    # Not due yet: the first retry waits 5 seconds.
    assert sender.flush() == []
    clock.now += 5
    outcomes = sender.flush()
    assert [o.status for o in outcomes] == ["sent"]
    assert q.count(PENDING) == 0
    assert len(api.calls) == 2


def test_backoff_doubles_and_is_capped(q, clock):
    rid = q.enqueue(report("A1"))
    delays = []
    for _ in range(9):
        before = clock.now
        delays.append(q.retry_later(rid, "down") - before)
    assert delays[:4] == [5, 10, 20, 40]
    assert max(delays) == 300


def test_rejected_reports_are_not_retried_but_are_kept(q, clock):
    sender = Sender(q, FakeApi(PermanentApiError("HTTP 400: Falta el modelo", 400)))
    outcome = sender.submit(report("A1"))
    assert outcome.status == "failed"
    clock.now += 3600
    assert sender.flush() == []
    assert q.count(FAILED) == 1

    assert q.requeue_failed() == 1
    assert [o.status for o in sender.flush()] == ["sent"]


def test_flush_keeps_order_and_stops_at_the_first_connection_error(q, clock):
    api = FakeApi(TransientApiError("down"), TransientApiError("down"), TransientApiError("down"))
    sender = Sender(q, api)
    for serial in ("A1", "A2", "A3"):
        sender.submit(report(serial))
    assert q.count(PENDING) == 3

    clock.now += 60
    api.errors = [TransientApiError("still down")]
    outcomes = sender.flush()
    # The first one failed again, so the other two were not even tried.
    assert [o.status for o in outcomes] == ["queued"]

    clock.now += 600
    outcomes = sender.flush()
    assert [o.status for o in outcomes] == ["sent", "sent", "sent"]
    assert [c["serial"] for c in api.calls[-3:]] == ["A1", "A2", "A3"]


def test_survives_a_restart(tmp_path, clock):
    path = str(tmp_path / "queue.db")
    first = SendQueue(path, clock=clock)
    Sender(first, FakeApi(TransientApiError("down"))).submit(report("A1"))
    first.close()

    clock.now += 10
    second = SendQueue(path, clock=clock)
    assert second.count(PENDING) == 1
    assert [o.status for o in Sender(second, FakeApi()).flush()] == ["sent"]
    second.close()


def test_a_report_being_sent_is_hidden_from_flush_and_released_after_a_crash(q, clock):
    rid = q.enqueue(report("A1"), in_flight=True)
    assert q.due() == []  # the background flush must not send it a second time
    clock.now += 1
    assert q.release_in_flight() == 1  # what main() does at startup
    assert [r.id for r in q.due()] == [rid]
    assert IN_FLIGHT_HOLD > 0


def test_purges_old_sent_rows_only(q, clock):
    Sender(q, FakeApi()).submit(report("OLD"))
    Sender(q, FakeApi(TransientApiError("down"))).submit(report("PENDING"))
    clock.now += 31 * 86400
    assert q.purge_sent(older_than_days=30) == 1
    assert q.count(PENDING) == 1
