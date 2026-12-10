"""HTTP client for the NetStock API, authenticated with X-Agent-Key."""

from __future__ import annotations

from typing import Any

import requests


class ApiError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class TransientApiError(ApiError):
    """Worth retrying later: no connection, timeout, 5xx, 429, or a key/permission problem fixed in config."""


class PermanentApiError(ApiError):
    """The API rejected the data itself (400/404/422): retrying the same report will not help."""


# 401/403 mean the key is wrong, revoked or restricted to another branch. The report itself is fine,
# so it stays queued until the config is fixed instead of being dropped.
TRANSIENT_STATUSES = {401, 403, 408, 425, 429}


class ApiClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        timeout: float = 10,
        verify: bool | str = True,
        session: requests.Session | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.verify = verify
        self.session = session or requests.Session()
        self.session.headers.update({"X-Agent-Key": api_key, "User-Agent": "netstock-agent"})

    def report_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", "/agent/devices", json=payload)

    def ping(self) -> dict[str, Any]:
        return self._request("GET", "/agent/ping")

    def _request(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        try:
            res = self.session.request(
                method, self.base_url + path, timeout=self.timeout, verify=self.verify, **kwargs
            )
        except requests.RequestException as exc:
            raise TransientApiError(f"sin conexión con la API ({exc.__class__.__name__})") from exc

        if res.ok:
            try:
                return res.json()
            except ValueError as exc:
                raise TransientApiError("respuesta inválida de la API", res.status_code) from exc

        message = _error_message(res)
        if res.status_code >= 500 or res.status_code in TRANSIENT_STATUSES:
            raise TransientApiError(message, res.status_code)
        raise PermanentApiError(message, res.status_code)


def _error_message(res: requests.Response) -> str:
    try:
        body = res.json()
        message = body.get("message") if isinstance(body, dict) else None
    except ValueError:
        message = None
    return f"HTTP {res.status_code}: {message or res.reason}"
