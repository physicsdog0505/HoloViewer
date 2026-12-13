#!/usr/bin/env python3
"""Local dev server for HoloDocchi Music Zone (#594).

Serves `site/` on an independent dev port (default 8799, never touching 8501/8502/8503),
routing `/m`, `/m/`, `/m/{videoId}`, and `/m/{videoId}/{startSeconds}` to `site/m/index.html`
with HTTP 200 so direct links and page reloads work identically to production.
"""
from __future__ import annotations

import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import urlsplit

SITE_DIR = Path(__file__).resolve().parent.parent / "site"
MUSIC_ROUTE_RE = re.compile(r"^/m(?:/[A-Za-z0-9_-]{11}(?:/\d+)?)?/?$")


class MusicDevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _redirect_ip_to_localhost(self) -> bool:
        host_header = self.headers.get("Host", "")
        if host_header.startswith("127.0.0.1"):
            target_host = host_header.replace("127.0.0.1", "localhost", 1)
            self.send_response(302)
            self.send_header("Location", f"http://{target_host}{self.path}")
            self.end_headers()
            return True
        return False

    def do_HEAD(self) -> None:
        if self._redirect_ip_to_localhost():
            return
        parsed = urlsplit(self.path)
        if MUSIC_ROUTE_RE.match(parsed.path):
            self.path = "/m/index.html"
        super().do_HEAD()

    def do_GET(self) -> None:
        if self._redirect_ip_to_localhost():
            return
        parsed = urlsplit(self.path)
        if MUSIC_ROUTE_RE.match(parsed.path):
            self.path = "/m/index.html"
        super().do_GET()


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve HoloDocchi site locally with /m routing.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8799)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), MusicDevHandler)
    print(f"HoloDocchi Music Zone dev server listening at http://localhost:{args.port}/m", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
