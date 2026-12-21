"""Server-side client using requests. Supply a named binary file object to submit."""
import json
from urllib.parse import quote, urlsplit
from uuid import uuid4

import requests


class Convertiva:
    def __init__(self, origin, key):
        url = urlsplit(origin)
        if url.scheme != "https" and url.hostname not in ("localhost", "127.0.0.1"):
            raise ValueError("Use HTTPS")
        self.base = origin.rstrip("/") + "/api/v1/jobs"
        self.headers = {"Authorization": "Bearer " + key}

    def submit(self, file, task, idempotency_key=None):
        job = {"tasks": {"convert": {**task, "operation": "convert"}}}
        headers = {**self.headers, "Idempotency-Key": idempotency_key or str(uuid4())}
        response = requests.post(self.base, headers=headers, data={"job": json.dumps(job)},
                                 files={"files": file}, timeout=180, allow_redirects=False)
        response.raise_for_status()
        return response.json()["data"]

    def status(self, job_id):
        return self._read(job_id, "").json()["data"]

    def download(self, job_id):
        return self._read(job_id, "/download").content

    def _read(self, job_id, suffix):
        response = requests.get(self.base + "/" + quote(job_id, safe="") + suffix,
                                headers=self.headers, timeout=180, allow_redirects=False)
        if response.status_code != 200:
            raise ValueError("Unexpected response status %s" % response.status_code)
        return response
