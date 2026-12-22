"""A small HTTP server that serves one folder with byte-range support and counts every request.

Run:  python range_server.py <folder>
It prints the port on its first line. Two control addresses are not counted:
  GET /__reset   clears the counters
  GET /__stats   returns {"requests": n, "bytes": n, "bad": n, "log": [[file, method, bytes], ...]}
The notebook runs it as a separate process so a reader that holds Python's GIL (pyogrio)
cannot block the server.
"""
import http.server
import json
import re
import sys
import threading
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve()
LOG = []
LOCK = threading.Lock()


class RangeHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def _send_json(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _file(self):
        f = (ROOT / self.path.split('?')[0].lstrip('/')).resolve()
        return f if f.is_file() and ROOT in f.parents else None

    def _record(self, name, method, n):
        with LOCK:
            LOG.append((name, method, n))

    def do_HEAD(self):
        f = self._file()
        if f is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Length', str(f.stat().st_size))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        self._record(f.name, 'HEAD', 0)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/__reset':
            with LOCK:
                LOG.clear()
            self._send_json({'ok': True})
            return
        if path == '/__stats':
            with LOCK:
                log = list(LOG)
            self._send_json({'requests': len(log), 'bytes': sum(x[2] for x in log),
                             'bad': sum(x[1] == 'BAD' for x in log), 'log': log})
            return
        f = self._file()
        if f is None:
            self.send_error(404)
            return
        size = f.stat().st_size
        rng = self.headers.get('Range')
        if rng:
            m = re.fullmatch(r'bytes=(\d*)-(\d*)', rng.strip())
            if m is None:                      # multi-range requests are not supported
                self._record(f.name, 'BAD', 0)
                self.send_error(416)
                return
            a, b = m.groups()
            if a == '':
                start, end = max(size - int(b), 0), size - 1
            else:
                start, end = int(a), min(int(b) if b else size - 1, size - 1)
            if start > end:
                self._record(f.name, 'BAD', 0)
                self.send_error(416)
                return
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        else:
            start, end = 0, size - 1
            self.send_response(200)
        n = end - start + 1
        self.send_header('Content-Length', str(n))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        with open(f, 'rb') as fh:
            fh.seek(start)
            left = n
            while left > 0:
                chunk = fh.read(min(left, 1 << 20))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)
        self._record(f.name, 'GET', n)


if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), RangeHandler)
    server.daemon_threads = True
    print(server.server_address[1], flush=True)
    server.serve_forever()
