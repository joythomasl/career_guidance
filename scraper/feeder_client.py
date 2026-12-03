"""Authenticated, retry-bounded client for the scraper intake API."""

import hashlib
import os
import time
from urllib.parse import urlsplit

import requests


class FeederError(RuntimeError):
    pass


def stable_external_id(source: str, url: str, title: str, body: str = "") -> str:
    canonical = "\n".join((source.strip().lower(), url.strip().rstrip("/").split("?", 1)[0], title.strip().lower()))
    if not url.strip() and not title.strip():
        canonical += "\n" + body.strip()
    return f"{source.strip().lower().replace(' ', '-')}:" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class FeederClient:
    def __init__(self, base_url: str | None = None, token: str | None = None, session=None):
        self.base_url = (base_url or os.getenv("FEEDER_API_URL", "http://localhost:3000")).strip().rstrip("/")
        self.token = (token if token is not None else os.getenv("SCRAPER_API_TOKEN", os.getenv("INGEST_TOKEN", ""))).strip()
        parsed = urlsplit(self.base_url)
        local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        if parsed.scheme != "https" and not (local and parsed.scheme == "http"):
            raise FeederError("FEEDER_API_URL must use HTTPS (HTTP is allowed only for localhost)")
        if parsed.username or parsed.password or not parsed.hostname or parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
            raise FeederError("FEEDER_API_URL must be an origin without embedded credentials")
        if len(self.token) < 32:
            raise FeederError("SCRAPER_API_TOKEN must contain at least 32 characters")
        self.session = session or requests.Session()
        self.session.headers.update({"X-Scraper-Token": self.token, "User-Agent": "JobWay-Scraper/1.0"})

    def preflight(self) -> None:
        try:
            health = self.session.get(f"{self.base_url}/health", timeout=(5, 10), allow_redirects=False)
            if health.status_code != 200:
                raise FeederError(f"Backend health check returned HTTP {health.status_code}")
            probe = self.session.post(f"{self.base_url}/api/ingest", json={}, timeout=(5, 10), allow_redirects=False)
            if probe.status_code != 400:
                raise FeederError(f"Scraper authentication preflight expected HTTP 400, got {probe.status_code}")
        except requests.RequestException as exc:
            raise FeederError(f"Backend preflight failed: {exc.__class__.__name__}") from exc

    def ingest(self, record: dict) -> dict:
        last_error = None
        for attempt in range(4):
            try:
                response = self.session.post(
                    f"{self.base_url}/api/ingest", json=record,
                    timeout=(5, 30), allow_redirects=False,
                )
                if response.status_code in {502, 503, 504} and attempt < 3:
                    time.sleep(2 ** attempt)
                    continue
                if response.status_code not in {200, 201, 202}:
                    raise FeederError(f"Ingestion returned HTTP {response.status_code}")
                return response.json()
            except requests.RequestException as exc:
                last_error = exc
                if attempt == 3:
                    break
                time.sleep(2 ** attempt)
        raise FeederError(f"Ingestion request failed: {type(last_error).__name__ if last_error else 'unknown error'}")
