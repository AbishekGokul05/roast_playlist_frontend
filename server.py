from __future__ import annotations

import os
from http import HTTPStatus
from http.client import IncompleteRead
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, build_opener
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
BACKEND_URL = os.getenv("ROAST_SPOTIFY_BACKEND_URL", "http://127.0.0.1:8888").rstrip("/")
HOST = os.getenv("ROAST_SPOTIFY_FRONTEND_HOST", "127.0.0.1")
PORT = int(os.getenv("ROAST_SPOTIFY_FRONTEND_PORT", "8889"))

HOP_BY_HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
}

STATIC_EXTENSIONS = {".css", ".js", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp"}
PROXY_PREFIXES = ("/login", "/callback", "/home", "/playlist/tracks", "/health")


class NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(NoRedirectHandler)


class FrontendHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format: str, *args):
        return

    def do_GET(self):
        self._dispatch()

    def do_POST(self):
        self._dispatch()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def _dispatch(self):
        path = self.path.split("?", 1)[0]

        if self._should_proxy(path):
            self._proxy_request()
            return

        if self._should_serve_static(path):
            if path in {"/", ""}:
                self.path = "/index.html"
            super().do_GET()
            return

        self.path = "/index.html"
        super().do_GET()

    def _should_proxy(self, path: str) -> bool:
        return path.startswith(PROXY_PREFIXES)

    def _should_serve_static(self, path: str) -> bool:
        if path in {"/", ""}:
            return True

        suffix = Path(path).suffix.lower()
        if suffix in STATIC_EXTENSIONS:
            return True

        candidate = (ROOT / path.lstrip("/")).resolve()
        try:
            candidate.relative_to(ROOT)
        except ValueError:
            return False

        return candidate.is_file()

    def _proxy_request(self):
        proxy_path = self.path
        base_path = proxy_path.split("?", 1)[0]
        if base_path == "/home":
            query = proxy_path.split("?", 1)[1] if "?" in proxy_path else ""
            proxy_path = "/"
            if query:
                proxy_path = f"{proxy_path}?{query}"

        target_url = f"{BACKEND_URL}{proxy_path}"
        request_body = None

        if self.command in {"POST", "PUT", "PATCH"}:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length:
                request_body = self.rfile.read(content_length)

        request_headers = {
            key: value
            for key, value in self.headers.items()
            if key.lower() not in HOP_BY_HOP_HEADERS and key.lower() != "host"
        }
        request_headers["Host"] = urlsplit(BACKEND_URL).netloc

        request = Request(target_url, data=request_body, headers=request_headers, method=self.command)

        try:
            response = OPENER.open(request, timeout=60)
        except HTTPError as error:
            response = error
        except URLError as error:
            self.send_error(HTTPStatus.BAD_GATEWAY, explain=str(error.reason))
            return

        with response:
            self.send_response(getattr(response, "status", HTTPStatus.OK))

            for key, value in response.headers.items():
                if key.lower() in HOP_BY_HOP_HEADERS:
                    continue
                self.send_header(key, value)

            self.end_headers()

            try:
                body = response.read()
            except IncompleteRead as error:
                body = error.partial

            if body:
                self.wfile.write(body)


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), FrontendHandler)
    print(f"Frontend running at http://{HOST}:{PORT}")
    print(f"Proxying backend requests to {BACKEND_URL}")
    server.serve_forever()


if __name__ == "__main__":
    main()