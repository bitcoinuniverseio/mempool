# Explorer Release Provenance, CRC20 Image Identity, Cutover, and Rollback Runbook

**Updated:** 2026-12-19T20:18:00Z  
**Scope:** Authorized release cutover for Bitcoin Universe Explorer (`explorer.bitcoinuniverse.io`), overlay (`backend-apis`), and first-party protocol indexers (`index-atomicals-nfts-and-realms`, `index-atomicals`, `index-crc20`, `index-dmt`, `index-bitmap`, `index-ordinals`, `index-tap`, `index-stamps`).

---

## 1. Merged Code vs. Live Running Revisions

Merged code on default branches differs from running revisions until authorized cutover is executed and served build identity is verified on each host.

| Repository | Verified Merged / Target Revision | Live Running Revision (2026-12-19 20:01Z) | Status |
| :--- | :--- | :--- | :--- |
| `bitcoinuniverseio/index-atomicals-nfts-and-realms` | `main` `e8b7c3c9e758556e4a04aa71dbbd2066d4d82022` (PR `#105`) | `1d9109c68d95d2868da7be6f51f8e65fd0cc1bf8` (`:3014`) | Merged (`ci/test` green); awaiting authorized deploy |
| `bitcoinuniverseio/index-atomicals` | `main` `786f4e74e6c4e9f70715273bf5d3c7794b83015b` (PR `#98`) | Pre-#98 (`:38043`, `checkpoint: null`) | Merged (2/2 CI green); awaiting authorized deploy |
| `bitcoinuniverseio/index-crc20` | `main` `06001b5fc887d22c5660378d4824816e79e35302` (PR `#3`) | Pre-#3 (`:38620`, `lag: 0`, `rpc: ok`) | Merged (`universe-ci/test` green); awaiting image build & single-writer cutover |
| `bitcoinuniverseio/index-dmt` | `main` `d340a403e028602b8bd0b66a7b06916b6f45a7cd` (PR `#35`) | Pre-#35 (`:38321`, stuck `919430` on `gettxoutproof`) | Merged (`ci/verify` green, 0 audit vulns); awaiting authorized deploy |
| `bitcoinuniverseio/backend-apis` | `main` `df6e5bee0d7e49ea44bd4954dc8f2cd55090f9e8` (PR `#282`) + PR `#283` (`f26810a`) | Pre-#282 overlay on `universe-indexers-2` | `#282` merged (7/7 CI green, 0 audit vulns); `#283` adds HTTP 200 wrong-provider rejection |
| `bitcoinuniverseio/mempool` | `develop` `faa98f9c1` + PR `#207` | Frontend & backend `a31ab6cc9` (`universe-indexers-2`) | `#205` (`a31ab6cc9`) live; `#207` reconciled with `faa98f9c1` + Xloop fixes |

---

## 2. `index-crc20` Build Provenance, Image Identity & Shared Sled Safety

### Build & Image Identity Contract
- **Source revision:** `bitcoinuniverseio/index-crc20` `main` `06001b5fc887d22c5660378d4824816e79e35302`
- **Container definition (`Dockerfile`):**
  - Builder stage: `rust:1.92-slim` compiling `cargo build --release --bin precop-tusm-indexer --bin precop-sidecar --bin rewind-ledger --bin vault-terms`
  - Runtime stage: `debian:trixie-slim`, non-root user `indexer`, `VOLUME ["/app/data"]`, healthcheck `GET http://127.0.0.1:${TUSM_API_PORT:-8080}/crc20/status`, entrypoint `precop-tusm-indexer`
- **Mandatory provenance capture before cutover (on authorized build host):**
  ```sh
  docker build \
    --label org.opencontainers.image.source=https://github.com/bitcoinuniverseio/index-crc20 \
    --label org.opencontainers.image.revision=06001b5fc887d22c5660378d4824816e79e35302 \
    -t universe/index-crc20:06001b5fc .
  docker inspect --format '{{.Id}} {{json .Config.Labels}}' universe/index-crc20:06001b5fc
  docker run --rm --entrypoint sha256sum universe/index-crc20:06001b5fc \
    /usr/local/bin/precop-tusm-indexer /usr/local/bin/precop-sidecar
  ```
- **Record prior running image digest before stopping the existing container:**
  ```sh
  docker inspect --format '{{.Image}} {{.Config.Image}}' <live-crc20-container>
  ```

### Single-Writer Shared Storage Guard (CRITICAL)
- **NEVER launch a second `precop-tusm-indexer` process or container against the shared `/app/data` Sled directory while the live writer is running.**
- Commit `06001b5fc` enforces graceful exit code `75` (`EX_TEMPFAIL`) on Sled lock contention instead of panicking or corrupting locks, but cutover MUST still follow strict stop-then-start order:
  1. Snapshot/record the live `/crc20/status` checkpoint height and hash plus current container image ID.
  2. Stop the live `index-crc20` unit cleanly (`systemctl stop` or `docker stop`) and confirm zero `precop-tusm-indexer` processes hold `/app/data`.
  3. Start the verified `06001b5fc` image against the same `/app/data` volume (zero destructive reset or reindex).
  4. Verify `GET /crc20/status` returns `lag: 0`, `rpc: ok`, and advancing tip height within 60 seconds.
- **Rollback:** Stop the new container, confirm `/app/data` lock is released, restart the preserved prior image digest, and verify `/crc20/status`.

---

## 3. Service-Identity Preflight Before Overlay Cutover

Live diagnostics identified misrouted upstream bindings where HTTP 200 answered from the wrong service (TAP returning ChainBloom; Stamps returning DMT). Before cutting over `backend-apis` (`df6e5bee0` + `#283`):

1. **TAP (`index-tap`):** Verify the configured origin answers `/ready` with TAP readiness fields (NOT `parserVersion: cblm-v1.0.0` or `index-chainbloom`) and answers `/token-explorer/tap` with `batch.source.protocol === "tap"` using the aligned bearer token in `overlay.env`.
2. **Stamps (`index-stamps`):** Verify the configured origin answers `/ready` and `/token-explorer/{stamps,src20,src101}` with Stamps/SRC-20/SRC-101 identity (NOT `dmt-ord-tap-*` or `protocol: "dmt"`).
3. **Atomicals (`index-atomicals-nfts-and-realms` & `index-atomicals`):**
   - After deploying `e8b7c3c9e` (`:3014`), verify `/v1/checkpoint` returns ONLY a real PoW Bitcoin block hash (`00000000...`), never `a45140afb7f4c1f0...`.
   - After deploying `786f4e74e` (`:38043`), verify `find_tickers` adapts page size cleanly and advances past `checkpoint: null`.
4. **DMT (`index-dmt`):** After deploying `d340a403e` (`:38321`), verify `provider.lastError` clears `gettxoutproof ... fetch failed` and height advances past `919430` without interrupting active catch-up.

---

## 4. Cutover & Rollback Order

1. **Indexers first (read-preserving, zero destructive reindex):**
   - `index-atomicals-nfts-and-realms` (`e8b7c3c9e`), `index-atomicals` (`786f4e74e`), `index-dmt` (`d340a403e`), `index-crc20` (`06001b5fc`, strict stop-then-start).
   - Keep each prior release symlink/container digest intact under `/var/lib/universe-explorer/rollback-*` or host release directory.
2. **Overlay (`backend-apis` `df6e5bee0` + `#283`):**
   - Blue/green instance on alternate loopback port; verify `/api/v1/universe/sources`, `/api/v1/universe/protocols/tap/activity`, `/api/v1/universe/protocols/stamps/activity`, `/api/v1/universe/receipt/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799`, and Zcash/Dogecoin endpoints before flipping gateway upstream.
3. **Explorer (`mempool` after `#207` merges to `develop` / `main`):**
   - Preserve prior release directory (`a31ab6cc9`) and systemd drop-in rollback copy (`20-release-a31ab6cc9.conf`).
   - Post-cutover live checks (desktop `1440px` and mobile `390px`, light & dark):
     - `/api/v1/backend-info` serves expected `releaseSha`.
     - `/api/v1/intelligence/quantum/pqsb` stays `status: complete`, `lagBlocks: 0`.
     - `/graphs/mining/hashrate-difficulty` renders full width (`>800px` canvas on `1440px` desktop).
     - `/pulse` renders immediately below header with zero blank state.
     - `/protocols` exits skeleton within 4 seconds with `0` broken images.
     - `/receipt/:txid` preserves confirmed transaction inclusion separately from incomplete asset proof.
4. **Rollback trigger & execution:**
   - Trigger rollback immediately on any 5xx spike, wrong-provider HTTP 200 acceptance, broken asset proof regression, or missing served `releaseSha`.
   - Restore prior systemd drop-in / release symlink / container image digest and reload gateway without touching database volumes.
