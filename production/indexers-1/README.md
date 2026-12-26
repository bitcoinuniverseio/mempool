# universe-indexers-1 RPC relay

`rpc_relay_v3.py` is the copy installed at `/opt/universe-bitcoin-rpc-relay/rpc_relay_v3.py`
and run by `universe-bitcoin-rpc-relay` (:28332) and `universe-bitcoin-rpc-relay-v2` (:28342).
Settings live in `/etc/universe-bitcoin-rpc-relay/rpc.json` on the host and are not tracked.

2026-12-19: error replies now carry the caller's request id (`_restore_request_id`).
Single calls go upstream with a shared id 0 for coalescing; errors were passed back
with id 0, so the explorer backend read Core's "not found" (-5) as an unknown failure
and refused every RBF history restore ("snapshot-restore-failed").
Backup of the previous file on the host: `rpc_relay_v3.py.bak-20261219-errid`.

# Explorer simulation bridge

`simulation_rpc_bridge.py` gives the Explorer package simulator (`/tools/package`,
`POST /api/v1/mempool/simulate`) the two node calls the shared relay refuses:
`decoderawtransaction` and `testmempoolaccept`. The relay and its allowlist stay as they are.
The policy page (`/tools/policy-lab`) and the PayJoin checks use it for `testmempoolaccept` only.

- **Scope:** its own loopback port and credential, those two calls only, one transaction or one
  package of at most 25 and 4,000,000 hex characters. No batches, no extra arguments, no
  broadcast, no signing.
- **Load:** at most 2 node calls at once, on top of the relays' 12 slots each. Nothing is cached.
- **Install:** `universe-explorer-simulation-rpc.service`; its header lists the port and the two
  credentials to supply.
- **Connect:** the Explorer backend reads `UNIVERSE_SIMULATION_RPC_ORIGIN`
  (`http://127.0.0.1:<port>`) and `UNIVERSE_SIMULATION_RPC_COOKIE_FILE` (the same
  `user:password`). Unset, the simulator keeps using the ordinary node client.
- **Check:** post an unsigned transaction to `/api/v1/mempool/simulate`. A decoded txid with the
  node's own rejection is success; 503 means the node was not asked. Then post the same one to
  `/api/v1/intelligence/policy/evaluations`, which also needs the relay.
- **Undo:** remove the two variables and restart the backend, then stop the unit.
