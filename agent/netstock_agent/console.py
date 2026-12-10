"""Console output shared by the main loop and the background resend thread."""

from __future__ import annotations

import datetime as dt
import threading

_lock = threading.Lock()
beep_enabled = True


def say(message: str = "") -> None:
    with _lock:
        stamp = dt.datetime.now().strftime("%H:%M:%S")
        print(f"[{stamp}] {message}" if message else "", flush=True)


def beep(ok: bool = True) -> None:
    if not beep_enabled:
        return
    try:
        import winsound

        if ok:
            winsound.Beep(1200, 150)
            winsound.Beep(1600, 150)
        else:
            winsound.Beep(400, 500)
    except Exception:
        print("\a", end="", flush=True)
