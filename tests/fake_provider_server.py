"""Minimal generic-provider fixture for local end-to-end acceptance."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


SUBMISSION: dict = {}


class Handler(BaseHTTPRequestHandler):
    def _json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/videos":
            self._json(404, {"message": "not found"})
            return
        if self.headers.get("Authorization") != "Bearer browser-secret":
            self._json(401, {"message": "bad key"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        SUBMISSION.clear()
        SUBMISSION.update(json.loads(self.rfile.read(length)))
        self._json(
            200,
            {
                "data": {
                    "id": "browser-provider-task",
                    "status": "queued",
                    "modelVersion": "browser-video-2026-12",
                }
            },
        )

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/videos/browser-provider-task":
            self._json(
                200,
                {
                    "data": {
                        "id": "browser-provider-task",
                        "status": "succeeded",
                        "modelVersion": "browser-video-2026-12",
                        "output": {
                            "url": "http://127.0.0.1:7914/outputs/browser-result.mp4"
                        },
                    }
                },
            )
            return
        if self.path == "/submission":
            self._json(200, SUBMISSION)
            return
        if self.path == "/outputs/browser-result.mp4":
            body = b"browser-acceptance-video-output"
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self._json(404, {"message": "not found"})

    def log_message(self, format: str, *args) -> None:
        return


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 7914), Handler).serve_forever()
