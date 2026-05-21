from __future__ import annotations

import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


DIST_ROOT = Path("/usr/share/nginx/html")
HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "4173"))


class SpaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_ROOT), **kwargs)

    def do_GET(self) -> None:
        requested_path = self.translate_path(self.path)
        if self.path == "/" or Path(requested_path).exists():
            super().do_GET()
            return

        self.path = "/index.html"
        super().do_GET()


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), SpaHandler)
    server.serve_forever()
