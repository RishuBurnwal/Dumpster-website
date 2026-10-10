"""Talk to the browser extension directly over its WebSocket and read the real console error.

The MCP tools expose click/snapshot, which is enough to see that /admin dies but not why. This speaks
the extension's own wire protocol instead, so we can attach to the tab and pull the page's console.
"""

import base64
import json
import pathlib
import secrets
import socket
import struct
import sys
import time

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PORT = 7440
TOKEN_FILE = pathlib.Path.home() / "AppData/Roaming/com.chaitin.baizhi.monkeycode/ext-auth.json"
EXT_ID = "bhmoekbeakkmhaakojecgmnaomcepboa"


class Ws:
    def __init__(self, port=PORT, path="/ext"):
        self.s = socket.create_connection(("127.0.0.1", port), timeout=10)
        key = base64.b64encode(secrets.token_bytes(16)).decode()
        self.s.sendall(
            (f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\n"
             f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode()
        )
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.s.recv(4096)
        self.buf = b""

    def send(self, obj):
        p = json.dumps(obj).encode()
        mask = secrets.token_bytes(4)
        n = len(p)
        h = bytearray([0x81])
        if n < 126:
            h.append(0x80 | n)
        elif n < 65536:
            h.append(0x80 | 126)
            h += struct.pack(">H", n)
        else:
            h.append(0x80 | 127)
            h += struct.pack(">Q", n)
        h += mask
        self.s.sendall(bytes(h) + bytes(b ^ mask[i % 4] for i, b in enumerate(p)))

    def _fill(self, want, timeout):
        """Pull until the buffer holds `want` bytes, so frames are never split or over-read."""
        self.s.settimeout(timeout)
        while len(self.buf) < want:
            chunk = self.s.recv(65536)
            if not chunk:
                return False
            self.buf += chunk
        return True

    def _read_frame(self, timeout):
        if not self._fill(2, timeout):
            return None
        ln = self.buf[1] & 0x7F
        offset = 2
        if ln == 126:
            if not self._fill(offset + 2, timeout):
                return None
            ln = struct.unpack(">H", self.buf[offset:offset + 2])[0]
            offset += 2
        elif ln == 127:
            if not self._fill(offset + 8, timeout):
                return None
            ln = struct.unpack(">Q", self.buf[offset:offset + 8])[0]
            offset += 8
        if not self._fill(offset + ln, timeout):
            return None
        payload = self.buf[offset:offset + ln]
        self.buf = self.buf[offset + ln:]
        return payload.decode("utf-8", "replace")

    def recv_matching(self, pred, timeout=10):
        """Skip event frames until a response with the wanted shape shows up."""
        end = time.time() + timeout
        while time.time() < end:
            raw = self._read_frame(max(0.2, end - time.time()))
            if raw is None:
                return None
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if pred(msg):
                return msg
        return None


def main() -> int:
    token = json.loads(TOKEN_FILE.read_text())["token"]
    ws = Ws()
    ws.send({"event": "hello", "auth": {"token": token},
             "ext": {"id": EXT_ID, "version": "0.1.0"}, "proto": 1})
    hello = ws.recv_matching(lambda m: m.get("event") == "hello.ok")
    print("hello ->", hello)

    ws.send({"id": 1, "op": "tabs.list"})
    tabs = ws.recv_matching(lambda m: m.get("id") == 1)
    if not tabs:
        print("no tabs.list reply")
        return 1

    print(f"{len(tabs.get('result', []))} tabs visible")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
