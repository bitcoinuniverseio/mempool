"""Loopback Bitcoin Core JSON-RPC relay with bounded LRU caching,
singleflight request coalescing, priority slot reservation, cached cookie auth,
and bounded memory footprint.

Protected JSON settings: client_user/client_password, cookie_path, upstream_port.
No secrets, credentials, request bodies, or transaction payloads are logged.
"""
import argparse
import base64
import collections
import ctypes
import gc
import hmac
import http.client
import json
import os
import pathlib
import select
import socket
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer

ALLOWED = frozenset(
    (
        "getblockchaininfo getnetworkinfo getindexinfo getblockcount "
        "getbestblockhash getblockhash getblockheader getblock getrawtransaction "
        "gettxout getmempoolinfo getrawmempool getmempoolentry getmempoolancestors "
        "getmempooldescendants estimatesmartfee getchaintips getdifficulty "
        "getconnectioncount uptime getdescriptorinfo deriveaddresses "
        "getblockfilter gettxoutproof verifytxoutproof sendrawtransaction "
        "getzmqnotifications getblockstats getnetworkhashps validateaddress "
        "getdeploymentinfo"
    ).split()
)

# Priority methods always get access to reserved slots (Core/wallet/payments/minting/tip)
PRIORITY_METHODS = frozenset(
    (
        "sendrawtransaction gettxout estimatesmartfee getblockcount "
        "getbestblockhash getblockchaininfo getmempoolinfo getnetworkinfo "
        "validateaddress"
    ).split()
)

SHORT_TTL_METHODS = {
    "getblockcount": 1.0,
    "getbestblockhash": 1.0,
    "getblockchaininfo": 2.0,
    "getmempoolinfo": 2.0,
    "getchaintips": 2.0,
    "estimatesmartfee": 5.0,
    "getdifficulty": 5.0,
    "getnetworkhashps": 5.0,
    "getconnectioncount": 5.0,
    "getnetworkinfo": 10.0,
    "getindexinfo": 5.0,
    "uptime": 5.0,
    "getdeploymentinfo": 30.0,
    "getzmqnotifications": 30.0,
}

CONFIRMED_CANDIDATE_METHODS = frozenset(
    ("getblockhash", "getblockheader", "getblock", "getblockstats", "getblockfilter", "getrawtransaction")
)

NEVER_CACHE_METHODS = frozenset(
    (
        "sendrawtransaction",
        "gettxout",
        "getrawmempool",
        "getmempoolentry",
        "getmempoolancestors",
        "getmempooldescendants",
        "gettxoutproof",
        "verifytxoutproof",
        "validateaddress",
        "deriveaddresses",
        "getdescriptorinfo",
        "help",
    )
)

MAX_REQUEST = 64 * 1024 * 1024
MAX_CACHE_BYTES = 128 * 1024 * 1024
MAX_CACHE_ENTRY_BYTES = 8 * 1024 * 1024
CONFIRMED_MIN_DEPTH = 12
CONFIRMED_TTL = 1800.0
RECENT_BLOCK_TTL = 2.0


def valid_deployment_info_params(params):
    return isinstance(params, list) and (
        len(params) == 0
        or (
            len(params) == 1
            and isinstance(params[0], str)
            and len(params[0]) == 64
            and all(c in "0123456789abcdef" for c in params[0])
        )
    )


def _try_malloc_trim():
    try:
        libc = ctypes.CDLL("libc.so.6")
        libc.malloc_trim(0)
    except Exception:
        pass


def _extract_result_bytes(raw_json_bytes):
    """Parse a Bitcoin Core JSON-RPC single response and return (result_json_bytes, parsed_result)
    if and only if error is null and result is present. Preserves exact result serialization."""
    try:
        obj = json.loads(raw_json_bytes)
    except Exception:
        return None, None
    if not isinstance(obj, dict) or obj.get("error") is not None or "result" not in obj:
        return None, None
    result_bytes = json.dumps(obj["result"], separators=(",", ":")).encode("utf-8")
    return result_bytes, obj["result"]


def _build_rpc_response(result_bytes, req_id, jsonrpc_ver=None):
    id_bytes = json.dumps(req_id, separators=(",", ":")).encode("utf-8")
    if jsonrpc_ver == "2.0":
        return b'{"jsonrpc":"2.0","result":' + result_bytes + b',"id":' + id_bytes + b"}\n"
    return b'{"result":' + result_bytes + b',"error":null,"id":' + id_bytes + b"}\n"


def _restore_request_id(raw, req_id, jsonrpc_ver=None):
    """Upstream single calls share id 0 so coalesced callers can share one call.
    Error replies must carry the caller's own id too, as Bitcoin Core would:
    a client that checks identity otherwise reads a plain "not found" (-5)
    as an unknown failure."""
    try:
        obj = json.loads(raw)
    except Exception:
        return raw
    if not isinstance(obj, dict) or obj.get("error") is None:
        return raw
    obj["id"] = req_id
    if jsonrpc_ver == "2.0":
        obj["jsonrpc"] = "2.0"
        obj.pop("result", None)
    return (json.dumps(obj, separators=(",", ":")) + "\n").encode("utf-8")


class ByteBoundedLRUCache:
    def __init__(self, max_bytes=MAX_CACHE_BYTES):
        self.max_bytes = max_bytes
        self.lock = threading.Lock()
        self.items = collections.OrderedDict()  # key -> (expires_at, result_bytes)
        self.total_bytes = 0
        self.hits = 0
        self.misses = 0
        self.evictions = 0

    def get(self, key, now):
        with self.lock:
            entry = self.items.get(key)
            if entry is None:
                self.misses += 1
                return None
            exp, data = entry
            if now >= exp:
                self.items.pop(key, None)
                self.total_bytes -= len(data)
                self.misses += 1
                return None
            self.items.move_to_end(key)
            self.hits += 1
            return data

    def put(self, key, data, ttl, now):
        sz = len(data)
        if ttl <= 0 or sz > MAX_CACHE_ENTRY_BYTES or sz > self.max_bytes:
            return
        exp = now + ttl
        with self.lock:
            old = self.items.pop(key, None)
            if old is not None:
                self.total_bytes -= len(old[1])
            while self.items and (self.total_bytes + sz > self.max_bytes):
                _, (_, ev_data) = self.items.popitem(last=False)
                self.total_bytes -= len(ev_data)
                self.evictions += 1
            self.items[key] = (exp, data)
            self.total_bytes += sz


class SingleFlight:
    def __init__(self):
        self.lock = threading.Lock()
        self.inflight = {}  # key -> threading.Event
        self.results = {}   # key -> (status, content_type, result_bytes_or_none, raw_data, err)
        self.coalesced = 0

    def run(self, key, fn):
        with self.lock:
            ev = self.inflight.get(key)
            if ev is not None:
                self.coalesced += 1
                leader = False
            else:
                ev = threading.Event()
                self.inflight[key] = ev
                leader = True
        if not leader:
            ev.wait(timeout=125)
            return self.results.get(key)
        try:
            res = fn()
            self.results[key] = res
            return res
        finally:
            with self.lock:
                self.inflight.pop(key, None)
            ev.set()
            # Clean up stored result shortly after waiters read it (waiters already hold ref or read under short window)
            def _cleanup(k=key):
                time.sleep(0.5)
                self.results.pop(k, None)
            threading.Thread(target=_cleanup, daemon=True).start()


class Relay(HTTPServer):
    allow_reuse_address = True
    request_queue_size = 128

    def __init__(self, address, settings):
        assert address[0] == "127.0.0.1", "Relay must bind loopback only"
        self.settings = settings
        self.client_auth = (
            "Basic "
            + base64.b64encode(
                (settings["client_user"] + ":" + settings["client_password"]).encode()
            ).decode()
        )
        # Bounded worker pool: prevents unbounded thread creation & glibc arena bloat
        self.max_workers = 64
        self.client_slots = threading.BoundedSemaphore(128)
        self.executor = ThreadPoolExecutor(max_workers=self.max_workers, thread_name_prefix="rpc-w")
        # Upstream budget: 12 total slots; 4 reserved for priority (Core/wallet/tx/tip), 8 for general/indexer
        self.total_upstream_slots = threading.BoundedSemaphore(12)
        self.general_upstream_slots = threading.BoundedSemaphore(8)
        self.pool_lock = threading.Lock()
        self.idle_connections = []
        # Auth cookie cache (refreshed every 30s or immediately on 401)
        self._auth_lock = threading.Lock()
        self._cached_upstream_auth = None
        self._cached_upstream_auth_at = 0.0
        # Response cache & singleflight
        self.cache = ByteBoundedLRUCache(MAX_CACHE_BYTES)
        self.sf = SingleFlight()
        self._tip_height = 0
        self._tip_lock = threading.Lock()
        self._stats_lock = threading.Lock()
        self.method_counts = collections.Counter()
        self.upstream_calls = 0
        self.started_at = time.time()
        # Periodic memory trim thread
        threading.Thread(target=self._maintenance_loop, daemon=True).start()
        super().__init__(address, Handler)

    def _maintenance_loop(self):
        while True:
            time.sleep(60)
            gc.collect()
            _try_malloc_trim()

    def get_request(self):
        request, address = super().get_request()
        request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        request.settimeout(120)
        return (request, address)

    def process_request(self, request, client_address):
        if not self.client_slots.acquire(blocking=False):
            try:
                request.sendall(
                    b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                )
            finally:
                self.shutdown_request(request)
            return
        try:
            self.executor.submit(self._handle_client, request, client_address)
        except BaseException:
            self.client_slots.release()
            self.shutdown_request(request)

    def _handle_client(self, request, client_address):
        try:
            self.finish_request(request, client_address)
        except Exception:
            self.handle_error(request, client_address)
        finally:
            self.shutdown_request(request)
            self.client_slots.release()

    def upstream_auth(self, force_refresh=False):
        now = time.monotonic()
        with self._auth_lock:
            if not force_refresh and self._cached_upstream_auth and (now - self._cached_upstream_auth_at) < 30.0:
                return self._cached_upstream_auth
        settings = self.settings
        if settings.get("namespace_cookie", True):
            pid = int(
                subprocess.check_output(
                    ["systemctl", "show", "bitcoin-reindex.service", "--value", "-p", "MainPID"],
                    text=True,
                    timeout=5,
                ).strip()
            )
            if pid <= 0:
                raise RuntimeError("Owned node unavailable")
            path = pathlib.Path("/proc") / str(pid) / "root" / settings["cookie_path"].lstrip("/")
        else:
            path = pathlib.Path(settings["cookie_path"])
        cookie = path.read_text().strip()
        if ":" not in cookie:
            raise RuntimeError("Cookie unavailable")
        auth = "Basic " + base64.b64encode(cookie.encode()).decode()
        with self._auth_lock:
            self._cached_upstream_auth = auth
            self._cached_upstream_auth_at = now
        return auth

    def take_upstream(self, is_priority=False):
        if not is_priority:
            if not self.general_upstream_slots.acquire(timeout=120):
                raise TimeoutError("General upstream queue full")
        try:
            if not self.total_upstream_slots.acquire(timeout=120):
                raise TimeoutError("Private upstream queue full")
        except BaseException:
            if not is_priority:
                self.general_upstream_slots.release()
            raise
        with self.pool_lock:
            connection = (
                self.idle_connections.pop()
                if self.idle_connections
                else http.client.HTTPConnection(
                    "127.0.0.1", int(self.settings.get("upstream_port", 8332)), timeout=120
                )
            )
        if connection.sock is not None and select.select([connection.sock], [], [], 0)[0]:
            connection.close()
        return connection

    def release_upstream(self, connection, reusable, is_priority=False):
        try:
            if connection is not None:
                if reusable:
                    with self.pool_lock:
                        if len(self.idle_connections) < 12:
                            self.idle_connections.append(connection)
                        else:
                            connection.close()
                else:
                    connection.close()
        finally:
            self.total_upstream_slots.release()
            if not is_priority:
                self.general_upstream_slots.release()

    def update_tip(self, h):
        if isinstance(h, int) and h > 0:
            with self._tip_lock:
                if h > self._tip_height:
                    self._tip_height = h

    def get_tip(self):
        with self._tip_lock:
            return self._tip_height

    def cache_key_for(self, method, params):
        if method in NEVER_CACHE_METHODS:
            return None
        if method in SHORT_TTL_METHODS or method in CONFIRMED_CANDIDATE_METHODS:
            try:
                return method + ":" + json.dumps(params, separators=(",", ":"), sort_keys=True)
            except Exception:
                return None
        return None

    def compute_ttl(self, method, params, parsed_result):
        if method == "getblockcount" and isinstance(parsed_result, int):
            self.update_tip(parsed_result)
            return SHORT_TTL_METHODS[method]
        if method == "getblockchaininfo" and isinstance(parsed_result, dict):
            self.update_tip(parsed_result.get("blocks", 0))
            return SHORT_TTL_METHODS[method]
        if method in SHORT_TTL_METHODS:
            return SHORT_TTL_METHODS[method]
        if method == "getblockhash":
            if isinstance(params, list) and len(params) == 1 and isinstance(params[0], int):
                tip = self.get_tip()
                if tip > 0 and params[0] <= tip - CONFIRMED_MIN_DEPTH:
                    return CONFIRMED_TTL
                return RECENT_BLOCK_TTL
            return 0.0
        if method in ("getblock", "getblockheader"):
            if isinstance(parsed_result, dict):
                confs = parsed_result.get("confirmations", 0)
                if isinstance(confs, int):
                    if confs >= CONFIRMED_MIN_DEPTH:
                        return CONFIRMED_TTL
                    if confs > 0:
                        return RECENT_BLOCK_TTL
                return 0.0
            # Verbosity 0 hex string: short 3s coalesce window (reorg-safe, deduplicates block fan-out)
            if isinstance(parsed_result, str) and len(parsed_result) > 100:
                return 3.0
            return 0.0
        if method == "getblockstats":
            if isinstance(parsed_result, dict):
                h = parsed_result.get("height", 0)
                tip = self.get_tip()
                if isinstance(h, int) and tip > 0 and h <= tip - CONFIRMED_MIN_DEPTH:
                    return CONFIRMED_TTL
                return RECENT_BLOCK_TTL
            return 0.0
        if method == "getblockfilter":
            return 5.0
        if method == "getrawtransaction":
            if isinstance(parsed_result, dict):
                confs = parsed_result.get("confirmations", 0)
                if isinstance(confs, int) and confs >= CONFIRMED_MIN_DEPTH:
                    return 600.0
                return 0.0
            return 0.0
        return 0.0

    def stats_snapshot(self):
        with self._stats_lock:
            top = dict(self.method_counts.most_common(25))
            up = self.upstream_calls
        total_cache = self.cache.hits + self.cache.misses
        return {
            "uptime_s": round(time.time() - self.started_at, 1),
            "tip_height": self.get_tip(),
            "cache_hits": self.cache.hits,
            "cache_misses": self.cache.misses,
            "cache_hit_ratio": round(self.cache.hits / total_cache, 4) if total_cache else 0.0,
            "cache_bytes": self.cache.total_bytes,
            "cache_entries": len(self.cache.items),
            "cache_evictions": self.cache.evictions,
            "singleflight_coalesced": self.sf.coalesced,
            "upstream_calls": up,
            "top_methods": top,
        }


def upstream_exchange(server, body, retryable, is_priority):
    connection = None
    acquired = False
    reusable = False
    try:
        connection = server.take_upstream(is_priority=is_priority)
        acquired = True
        with server._stats_lock:
            server.upstream_calls += 1
        for attempt in range(2):
            try:
                auth = server.upstream_auth(force_refresh=(attempt == 1))
                connection.request("POST", "/", body, {"Authorization": auth, "Content-Type": "application/json"})
                response = connection.getresponse()
                data = response.read()
                if response.status == 401 and attempt == 0:
                    reusable = False
                    connection.close()
                    connection = http.client.HTTPConnection(
                        "127.0.0.1", int(server.settings.get("upstream_port", 8332)), timeout=120
                    )
                    continue
                reusable = (not response.will_close) and (response.status != 401)
                return response.status, response.getheader("Content-Type") or "application/json", data
            except Exception as error:
                connection.close()
                safe = isinstance(
                    error,
                    (
                        http.client.RemoteDisconnected,
                        http.client.CannotSendRequest,
                        http.client.ResponseNotReady,
                        BrokenPipeError,
                        ConnectionResetError,
                        ConnectionAbortedError,
                    ),
                )
                again = retryable and attempt == 0 and safe
                print(
                    json.dumps({"event": "rpc_transport_failure", "category": type(error).__name__, "read_retry": again}),
                    flush=True,
                )
                if not again:
                    raise
                connection = http.client.HTTPConnection(
                    "127.0.0.1", int(server.settings.get("upstream_port", 8332)), timeout=120
                )
        raise RuntimeError("Bounded transport retry exhausted")
    finally:
        if acquired:
            server.release_upstream(connection, reusable, is_priority=is_priority)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def reply(self, status, payload, content_type="application/json"):
        data = payload if isinstance(payload, bytes) else (json.dumps(payload) + "\n").encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.connection.settimeout(30)
        if not hmac.compare_digest(self.headers.get("Authorization", ""), self.server.client_auth):
            self.reply(401, {"error": "Client authentication required"})
            return
        if self.path == "/_relay_stats":
            self.reply(200, self.server.stats_snapshot())
            return
        self.reply(404, {"error": "RPC path unavailable"})

    def do_POST(self):
        self.connection.settimeout(120)
        if not hmac.compare_digest(self.headers.get("Authorization", ""), self.server.client_auth):
            self.reply(401, {"error": "Client authentication required"})
            return
        if self.path != "/":
            self.reply(404, {"error": "RPC path unavailable"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_REQUEST:
                raise ValueError("Request length")
            body = self.rfile.read(length)
            request = json.loads(body)
            is_batch = isinstance(request, list)
            batch = request if is_batch else [request]
            if not batch or any(
                (
                    not isinstance(x, dict)
                    or not (
                        x.get("method") in ALLOWED
                        or (x.get("method") == "help" and x.get("params") == ["help"])
                    )
                )
                for x in batch
            ):
                self.reply(403, {"error": "RPC method outside indexer relay scope"})
                return
            if any(
                (
                    x.get("method") == "getdeploymentinfo"
                    and (not valid_deployment_info_params(x.get("params", [])))
                )
                for x in batch
            ):
                self.reply(403, {"error": "Invalid read-only deployment information parameters"})
                return
        except (ValueError, TypeError):
            self.reply(400, {"error": "Invalid RPC request"})
            return

        with self.server._stats_lock:
            for item in batch:
                self.server.method_counts[item.get("method", "?")] += 1

        now = time.monotonic()

        # Fast path: single cacheable request with LRU + singleflight coalescing
        if not is_batch:
            req = batch[0]
            method = req.get("method")
            params = req.get("params", [])
            req_id = req.get("id")
            jsonrpc_ver = req.get("jsonrpc")
            ckey = self.server.cache_key_for(method, params)
            if ckey is not None:
                cached = self.server.cache.get(ckey, now)
                if cached is not None:
                    self.reply(200, _build_rpc_response(cached, req_id, jsonrpc_ver), "application/json")
                    return
                is_priority = method in PRIORITY_METHODS
                # Normalize upstream payload (fixed id=0) so coalesced callers share exact upstream call
                norm_body = json.dumps(
                    {"jsonrpc": "1.0", "id": 0, "method": method, "params": params},
                    separators=(",", ":"),
                ).encode("utf-8")

                def _fetch():
                    try:
                        status, ctype, data = upstream_exchange(self.server, norm_body, True, is_priority)
                        if status == 200:
                            rbytes, parsed = _extract_result_bytes(data)
                            if rbytes is not None:
                                ttl = self.server.compute_ttl(method, params, parsed)
                                if ttl > 0:
                                    self.server.cache.put(ckey, rbytes, ttl, time.monotonic())
                                return (200, "application/json", rbytes, None, None)
                        return (status, ctype, None, data, None)
                    except Exception as err:
                        return (503, "text/plain", None, b"Owned node temporarily unavailable\n", err)

                res = self.server.sf.run(ckey, _fetch)
                if res is None:
                    self.reply(503, b"Owned node temporarily unavailable\n", "text/plain")
                    return
                status, ctype, rbytes, raw_data, _ = res
                if status == 401:
                    self.reply(503, b"Owned node authentication unavailable\n", "text/plain")
                elif rbytes is not None:
                    self.reply(200, _build_rpc_response(rbytes, req_id, jsonrpc_ver), "application/json")
                else:
                    self.reply(status, _restore_request_id(raw_data, req_id, jsonrpc_ver), ctype)
                return

        # Batch fast-path: if every item in batch hits cache, answer directly without hitting bitcoind!
        if is_batch:
            all_hit = True
            assembled = []
            for item in batch:
                ck = self.server.cache_key_for(item.get("method"), item.get("params", []))
                if ck is None:
                    all_hit = False
                    break
                hit = self.server.cache.get(ck, now)
                if hit is None:
                    all_hit = False
                    break
                assembled.append(_build_rpc_response(hit, item.get("id"), item.get("jsonrpc")).rstrip(b"\n"))
            if all_hit:
                self.reply(200, b"[" + b",".join(assembled) + b"]\n", "application/json")
                return

        # Uncached or non-cacheable single/batch request -> priority-budgeted upstream pool
        retryable = all(x.get("method") != "sendrawtransaction" for x in batch)
        is_priority = any(x.get("method") in PRIORITY_METHODS for x in batch)
        try:
            status, ctype, data = upstream_exchange(self.server, body, retryable, is_priority)
            if status == 401:
                self.reply(503, b"Owned node authentication unavailable\n", "text/plain")
                return
            # opportunistically populate cache from successful batch responses
            if is_batch and status == 200 and len(data) <= MAX_CACHE_ENTRY_BYTES * 2:
                try:
                    resp_list = json.loads(data)
                    if isinstance(resp_list, list) and len(resp_list) == len(batch):
                        tnow = time.monotonic()
                        for req_item, resp_item in zip(batch, resp_list):
                            if isinstance(resp_item, dict) and resp_item.get("error") is None and "result" in resp_item:
                                ck = self.server.cache_key_for(req_item.get("method"), req_item.get("params", []))
                                if ck is not None:
                                    ttl = self.server.compute_ttl(
                                        req_item.get("method"), req_item.get("params", []), resp_item["result"]
                                    )
                                    if ttl > 0:
                                        rb = json.dumps(resp_item["result"], separators=(",", ":")).encode("utf-8")
                                        self.server.cache.put(ck, rb, ttl, tnow)
                except Exception:
                    pass
            self.reply(status, data, ctype)
        except Exception:
            self.reply(503, b"Owned node temporarily unavailable\n", "text/plain")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--settings", required=True)
    parser.add_argument("--port", type=int, default=18332)
    args = parser.parse_args()
    path = pathlib.Path(args.settings)
    assert path.stat().st_mode & 0o077 == 0, "Settings must be private"
    settings = json.loads(path.read_text())
    Relay(("127.0.0.1", args.port), settings).serve_forever()
