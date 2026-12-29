"""Loopback bridge from the Explorer package simulator to Bitcoin Core.

The simulator asks the node two questions: what does this transaction say, and
would the mempool take it. Neither call is in the shared relay's allowlist, and
adding them there would open them to every relay client. This bridge has its own
credential, answers only those two calls, and cannot broadcast or sign.

Every request is checked and then rebuilt, so nothing a caller wrote apart from
transaction hex and the request id reaches the node. Nothing is cached, retried
or logged. On an upstream 401 (cookie rotated by a node restart) it exits so
systemd restarts it with the fresh cookie.
"""
import base64
import hmac
import http.client
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# The limits of the Explorer route, so an accepted package always fits here.
MAX_TRANSACTIONS = 25
MAX_HEX = 4_000_000
MAX_BODY = MAX_HEX + 65_536
MAX_RESPONSE = 32 * 1_048_576
MAX_CONNECTIONS = 8
# Node calls in flight, next to the 12 slots of each shared relay.
NODE_SLOTS = 2
SLOT_WAIT_SECONDS = 5
NODE_TIMEOUT_SECONDS = 10
HEX = re.compile(r'(?:[0-9a-fA-F]{2})+')


def read_secret(path):
    with open(path, 'rb') as file:
        value = file.read(1025).strip()
    if len(value) > 1024 or not re.fullmatch(rb'[^:\s]+:\S+', value):
        raise SystemExit('invalid credential file')
    return b'Basic ' + base64.b64encode(value)


def is_hex(value):
    return isinstance(value, str) and len(value) <= MAX_HEX and HEX.fullmatch(value) is not None


def checked(request):
    """The request to send to the node, or None when it is not one of the two calls."""
    if not isinstance(request, dict) or set(request) - {'jsonrpc', 'id', 'method', 'params'}:
        return None
    ident = request.get('id')
    if isinstance(ident, bool) or not isinstance(ident, (str, int)) or len(str(ident)) > 128:
        return None
    method, params = request.get('method'), request.get('params')
    if not isinstance(params, list) or len(params) != 1:
        return None
    if method == 'decoderawtransaction':
        if not is_hex(params[0]):
            return None
        return {'id': ident, 'method': 'decoderawtransaction', 'params': [params[0]]}
    if method == 'testmempoolaccept':
        raw = params[0]
        if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_TRANSACTIONS:
            return None
        if not all(is_hex(item) for item in raw) or sum(map(len, raw)) > MAX_HEX:
            return None
        return {'id': ident, 'method': 'testmempoolaccept', 'params': [list(raw)]}
    return None


class Bridge(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, port, node_port, node_auth, client_auth):
        super().__init__(('127.0.0.1', port), Handler)
        self.node_port = node_port
        self.node_auth = node_auth
        self.client_auth = client_auth
        self.connections = threading.BoundedSemaphore(MAX_CONNECTIONS)
        self.node_slots = threading.BoundedSemaphore(NODE_SLOTS)

    def process_request(self, request, address):
        if not self.connections.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.connections.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.connections.release()

    def ask_node(self, request):
        if not self.node_slots.acquire(timeout=SLOT_WAIT_SECONDS):
            raise TimeoutError('node slots busy')
        connection = http.client.HTTPConnection('127.0.0.1', self.node_port, timeout=NODE_TIMEOUT_SECONDS)
        try:
            body = json.dumps(request, separators=(',', ':')).encode()
            connection.request('POST', '/', body, {'Content-Type': 'application/json', 'Authorization': self.node_auth.decode('ascii')})
            response = connection.getresponse()
            if response.status == 401:
                os._exit(75)
            data = response.read(MAX_RESPONSE + 1)
            # Core states a rejected call in a 500 with a JSON body; both are answers.
            if response.status not in (200, 500) or len(data) > MAX_RESPONSE:
                raise ValueError('unusable node response')
            return response.status, data
        finally:
            connection.close()
            self.node_slots.release()


class Handler(BaseHTTPRequestHandler):
    server_version = 'explorer-simulation'
    sys_version = ''
    timeout = 15

    def log_message(self, *_args):
        return

    def reply(self, status, body=b'{}'):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        given = (self.headers.get('Authorization') or '').encode()
        if not hmac.compare_digest(given, self.server.client_auth):
            return self.reply(401)
        length = self.headers.get('Content-Length') or ''
        if self.path != '/' or not re.fullmatch(r'[0-9]{1,9}', length) or not 0 < int(length) <= MAX_BODY:
            return self.reply(400)
        try:
            request = checked(json.loads(self.rfile.read(int(length))))
        except (ValueError, RecursionError):
            return self.reply(400)
        if request is None:
            return self.reply(403)
        try:
            status, data = self.server.ask_node(request)
        except (ValueError, OSError, http.client.HTTPException):
            return self.reply(503)
        return self.reply(status, data)


if __name__ == '__main__':
    credentials = os.environ['CREDENTIALS_DIRECTORY']
    Bridge(
        int(os.environ['SIMULATION_LISTEN_PORT']),
        int(os.environ.get('SIMULATION_NODE_PORT', '8332')),
        read_secret(os.path.join(credentials, 'node.cookie')),
        read_secret(os.path.join(credentials, 'client.auth')),
    ).serve_forever(poll_interval=0.5)
