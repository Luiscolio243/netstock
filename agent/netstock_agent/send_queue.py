"""Write-ahead queue in SQLite: every report is stored before it is sent, so nothing is lost if the API is down
or the agent is closed. Sent rows are kept as a local log and purged after a while."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Protocol

from .api_client import PermanentApiError, TransientApiError

PENDING, SENT, FAILED = "pending", "sent", "failed"
# A report being sent right now is hidden from flush() for this long. If the agent dies mid-send,
# release_in_flight() at the next start makes it due again.
IN_FLIGHT_HOLD = 600


@dataclass
class QueuedReport:
    id: int
    payload: dict[str, Any]
    attempts: int
    created_at: float
    last_error: str | None = None
    status: str = PENDING


class SendQueue:
    def __init__(
        self,
        path: str,
        clock: Callable[[], float] = time.time,
        base_delay: float = 5,
        max_delay: float = 300,
    ):
        self.clock = clock
        self.base_delay = base_delay
        self.max_delay = max_delay
        self._lock = threading.Lock()
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        if path != ":memory:":
            self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute(
            """CREATE TABLE IF NOT EXISTS reports (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 payload TEXT NOT NULL,
                 status TEXT NOT NULL DEFAULT 'pending',
                 attempts INTEGER NOT NULL DEFAULT 0,
                 created_at REAL NOT NULL,
                 next_try_at REAL NOT NULL,
                 last_error TEXT,
                 sent_at REAL
               )"""
        )
        self._db.execute("CREATE INDEX IF NOT EXISTS reports_due ON reports(status, next_try_at)")

    def enqueue(self, payload: dict[str, Any], in_flight: bool = False) -> int:
        now = self.clock()
        with self._lock:
            cur = self._db.execute(
                "INSERT INTO reports (payload, created_at, next_try_at) VALUES (?, ?, ?)",
                (json.dumps(payload, ensure_ascii=False), now, now + IN_FLIGHT_HOLD if in_flight else now),
            )
            return int(cur.lastrowid)

    def release_in_flight(self) -> int:
        """Makes every pending report due now (used at startup)."""
        with self._lock:
            cur = self._db.execute(
                "UPDATE reports SET next_try_at = ? WHERE status = ? AND next_try_at > ?",
                (self.clock(), PENDING, self.clock()),
            )
            return cur.rowcount

    def get(self, report_id: int) -> QueuedReport | None:
        with self._lock:
            row = self._db.execute(
                "SELECT id, payload, attempts, created_at, last_error, status FROM reports WHERE id = ?",
                (report_id,),
            ).fetchone()
        return _to_report(row) if row else None

    def due(self, limit: int = 50) -> list[QueuedReport]:
        """Pending reports whose retry time has come, oldest first."""
        with self._lock:
            rows = self._db.execute(
                "SELECT id, payload, attempts, created_at, last_error, status FROM reports "
                "WHERE status = ? AND next_try_at <= ? ORDER BY id LIMIT ?",
                (PENDING, self.clock(), limit),
            ).fetchall()
        return [_to_report(r) for r in rows]

    def mark_sent(self, report_id: int) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE reports SET status = ?, sent_at = ?, last_error = NULL WHERE id = ?",
                (SENT, self.clock(), report_id),
            )

    def retry_later(self, report_id: int, error: str) -> float:
        """Exponential backoff: 5 s, 10 s, 20 s… capped at 5 minutes. Returns the next try time."""
        with self._lock:
            (attempts,) = self._db.execute("SELECT attempts FROM reports WHERE id = ?", (report_id,)).fetchone()
            delay = min(self.base_delay * (2**attempts), self.max_delay)
            next_try = self.clock() + delay
            self._db.execute(
                "UPDATE reports SET attempts = attempts + 1, next_try_at = ?, last_error = ? WHERE id = ?",
                (next_try, error, report_id),
            )
            return next_try

    def mark_failed(self, report_id: int, error: str) -> None:
        """Rejected by the API (bad data). Kept for inspection; --retry-failed puts it back in the queue."""
        with self._lock:
            self._db.execute(
                "UPDATE reports SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?",
                (FAILED, error, report_id),
            )

    def requeue_failed(self) -> int:
        with self._lock:
            cur = self._db.execute(
                "UPDATE reports SET status = ?, next_try_at = ? WHERE status = ?", (PENDING, self.clock(), FAILED)
            )
            return cur.rowcount

    def count(self, status: str = PENDING) -> int:
        with self._lock:
            (n,) = self._db.execute("SELECT COUNT(*) FROM reports WHERE status = ?", (status,)).fetchone()
            return int(n)

    def purge_sent(self, older_than_days: float = 30) -> int:
        cutoff = self.clock() - older_than_days * 86400
        with self._lock:
            cur = self._db.execute("DELETE FROM reports WHERE status = ? AND sent_at < ?", (SENT, cutoff))
            return cur.rowcount

    def close(self) -> None:
        with self._lock:
            self._db.close()


def _to_report(row: tuple[Any, ...]) -> QueuedReport:
    return QueuedReport(
        id=row[0], payload=json.loads(row[1]), attempts=row[2], created_at=row[3], last_error=row[4], status=row[5]
    )


class DeviceApi(Protocol):
    def report_device(self, payload: dict[str, Any]) -> dict[str, Any]: ...


@dataclass
class SendOutcome:
    """status: 'sent' (the API answered), 'queued' (will retry) or 'failed' (rejected, will not retry)."""

    status: str
    report_id: int
    response: dict[str, Any] | None = None
    error: str | None = None


class Sender:
    """Stores each report in the queue, then tries to deliver it. flush() retries what is pending."""

    def __init__(self, queue: SendQueue, api: DeviceApi):
        self.queue = queue
        self.api = api
        self._send_lock = threading.Lock()

    def submit(self, payload: dict[str, Any]) -> SendOutcome:
        # Stored first (nothing is lost if the send crashes), but held back from flush() while this call sends it.
        report_id = self.queue.enqueue(payload, in_flight=True)
        return self._deliver(report_id, payload)

    def flush(self, on_outcome: Callable[[QueuedReport, SendOutcome], None] | None = None) -> list[SendOutcome]:
        """Retries due reports in order. Stops at the first connection problem: the rest would fail the same way."""
        outcomes: list[SendOutcome] = []
        for item in self.queue.due():
            outcome = self._deliver(item.id, item.payload)
            outcomes.append(outcome)
            if on_outcome:
                on_outcome(item, outcome)
            if outcome.status == "queued":
                break
        return outcomes

    def _deliver(self, report_id: int, payload: dict[str, Any]) -> SendOutcome:
        # One delivery at a time, so the background flush and a new report never send the same row twice.
        with self._send_lock:
            current = self.queue.get(report_id)
            if current is None or current.status != PENDING:
                return SendOutcome("failed", report_id, error="ya no está pendiente en la cola")
            try:
                response = self.api.report_device(payload)
            except TransientApiError as exc:
                self.queue.retry_later(report_id, str(exc))
                return SendOutcome("queued", report_id, error=str(exc))
            except PermanentApiError as exc:
                self.queue.mark_failed(report_id, str(exc))
                return SendOutcome("failed", report_id, error=str(exc))
            self.queue.mark_sent(report_id)
            return SendOutcome("sent", report_id, response=response)
