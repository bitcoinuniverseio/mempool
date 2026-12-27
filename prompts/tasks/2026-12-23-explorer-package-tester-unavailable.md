# Package tester cannot check anything on the live site

STATUS: pending
OWNER: unassigned (backend)
UPDATED: 2026-12-23T08:30Z
DONE: Reproduced on the live site, and a very likely cause found in the repo. No code or access changed.
NEXT: The user or coordinator decides whether the node relay may allow `decoderawtransaction` and `testmempoolaccept`. If yes, update and deploy the relay, then redesign /tools/package around one answer: would this be accepted?
BLOCKER: That decision. It widens access on a shared node relay.
REF: production/indexers-1/rpc_relay_v3.py (ALLOWED), backend/src/api/mempool-intelligence/package-service.ts ($simulate)

## Evidence

On 2026-12-23 at about 08:16 UTC, POST /api/v1/mempool/simulate answered 503 for five requests, each holding the raw hex of one payment from the live recent list: "The node decoder is unavailable; transaction validity is unknown."

That message covers every decode error except code -22, so it does not show the underlying cause.

## Likely cause

- The relay in the repo passes a fixed list of node calls and answers 403 to the rest. `decoderawtransaction` and `testmempoolaccept` are not on the list. Checked on develop.
- The explorer feature-task session reports that POST /api/txs/test, which uses `testmempoolaccept`, also failed on the live site for 5 of 5 valid transactions, while `validateaddress`, which is allowed, works.
- Not confirmed: which list the deployed relay uses, and that it is what refuses these calls.
