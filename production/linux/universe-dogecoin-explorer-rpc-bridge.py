"""Loopback-only Dogecoin Core RPC bridge for the Universe explorer overlay.

The node authenticates with its rotating cookie only. The overlay speaks plain
Basic auth. This bridge checks the overlay's credential, allows only the read
methods the explorer uses (plus broadcast), and forwards with the node cookie.
On an upstream 401 (cookie rotated by a node restart) it exits so systemd
restarts it with the fresh cookie.
"""
import base64
import hmac
import http.client
import json
import os
import re
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CRED_DIR = os.environ.get('CREDENTIALS_DIRECTORY', '')
COOKIE_PATH = os.path.join(CRED_DIR, 'rpc.cookie')
CLIENT_PATH = os.path.join(CRED_DIR, 'client.auth')
UPSTREAM_PORT = int(os.environ.get('DOGE_RPC_UPSTREAM_PORT', '22598'))
LISTEN_PORT = int(os.environ.get('DOGE_RPC_LISTEN_PORT', '22566'))
MAX_BODY = 1_048_576
MAX_RESPONSE = 64 * 1_048_576
ALLOWED = frozenset({
    'getbestblockhash', 'getblock', 'getblockchaininfo', 'getblockcount', 'getblockhash',
    'getblockheader', 'getblocksubsidy', 'getchaintips', 'getdifficulty', 'getinfo',
    'getmempoolentry', 'getmempoolinfo', 'getmininginfo', 'getnetworkhashps', 'getnetworkinfo',
    'getnetworksolps', 'getrawmempool', 'getrawtransaction', 'gettxout', 'estimatefee',
    'estimatesmartfee', 'sendrawtransaction',
})


def read_secret(path):
    with open(path, 'rb') as file:
        value = file.read(1025).strip()
    if len(value) > 1024 or not re.fullmatch(rb'[^:\s]+:\S+', value):
        raise SystemExit('invalid credential file')
    return value


COOKIE = read_secret(COOKIE_PATH)
CLIENT = b'Basic ' + base64.b64encode(read_secret(CLIENT_PATH))


def allowed(request):
    if not isinstance(request, dict) or set(request) - {'jsonrpc', 'id', 'method', 'params'}:
        return False
    ident = request.get('id')
    if ident is not None and (not isinstance(ident, (str, int)) or isinstance(ident, bool) or len(str(ident)) > 128):
        return False
    params = request.get('params', [])
    return request.get('method') in ALLOWED and isinstance(params, list) and len(params) <= 8


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, handler):
        super().__init__(address, handler)
        self.slots = threading.BoundedSemaphore(32)

    def process_request(self, request, address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()


class Handler(BaseHTTPRequestHandler):
    server_version = 'doge-explorer-rpc'
    sys_version = ''

    def log_message(self, *_args):
        return

    def reply(self, status, body, ctype='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            given = (self.headers.get('Authorization') or '').encode()
            if not hmac.compare_digest(given, CLIENT):
                return self.reply(401, b'{}')
            length = int(self.headers.get('Content-Length') or 0)
            if length < 1 or length > MAX_BODY:
                return self.reply(400, b'{}')
            request = json.loads(self.rfile.read(length))
            if not allowed(request):
                return self.reply(403, b'{"result":null,"error":{"code":-32601,"message":"Method not allowed"},"id":null}')
            conn = http.client.HTTPConnection('127.0.0.1', UPSTREAM_PORT, timeout=30)
            try:
                body = json.dumps(request, separators=(',', ':')).encode()
                conn.request('POST', '/', body, {'Content-Type': 'application/json', 'Authorization': 'Basic ' + base64.b64encode(COOKIE).decode('ascii')})
                response = conn.getresponse()
                if response.status == 401:
                    os._exit(75)
                data = response.read(MAX_RESPONSE + 1)
                if len(data) > MAX_RESPONSE:
                    raise ValueError('upstream response too large')
            finally:
                conn.close()
            # Core answers RPC errors (unknown tx, bad params) with 404/500 and a JSON body; pass both through.
            return self.reply(response.status, data)
        except (ValueError, OSError, socket.timeout, http.client.HTTPException):
            return self.reply(503, b'{}')


if __name__ == '__main__':
    Server(('127.0.0.1', LISTEN_PORT), Handler).serve_forever(poll_interval=0.5)
