# universe-indexers-1 RPC relay

`rpc_relay_v3.py` is the copy installed at `/opt/universe-bitcoin-rpc-relay/rpc_relay_v3.py`
and run by `universe-bitcoin-rpc-relay` (:28332) and `universe-bitcoin-rpc-relay-v2` (:28342).
Settings live in `/etc/universe-bitcoin-rpc-relay/rpc.json` on the host and are not tracked.

2026-12-19: error replies now carry the caller's request id (`_restore_request_id`).
Single calls go upstream with a shared id 0 for coalescing; errors were passed back
with id 0, so the explorer backend read Core's "not found" (-5) as an unknown failure
and refused every RBF history restore ("snapshot-restore-failed").
Backup of the previous file on the host: `rpc_relay_v3.py.bak-20261219-errid`.
