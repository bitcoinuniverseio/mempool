# Explorer Release Provenance, CRC20 Image Identity, Cutover, and Rollback Runbook

**Updated:** 2026-12-19T21:48:00Z  
**Scope:** Authorized release cutover for Bitcoin Universe Explorer (`explorer.bitcoinuniverse.io`), overlay (`backend-apis`), and first-party protocol indexers (`index-atomicals-nfts-and-realms`, `index-atomicals`, `index-crc20`, `index-dmt`, `index-bitmap`, `index-ordinals`, `index-tap`, `index-stamps`, `index-alkanes`, `index-doge-tap`).

---

## 1. Merged Code vs. Live Running Revisions

Merged code on default branches differs from running revisions until authorized cutover is executed and served build identity is verified on each host.

| Repository | Verified Merged / Target Revision | Live Verified Revision (2026-12-19 21:45Z) | Status & Live Evidence |
| :--- | :--- | :--- | :--- |
| `bitcoinuniverseio/index-atomicals-nfts-and-realms` | `main` `e8b7c3c9e758556e4a04aa71dbbd2066d4d82022` (PR `#105`) | **LIVE** on `universe-indexers-1` (`:3014`, drop-in backup `50-release-bounded-family-page.conf.bak-20261219`) | Deployed and active (`sourceRevision: sha256:c0e3c7bdffed...`, `genesisHash` populated, `providerBitcoinBlockHash` separated from `sourceFingerprint`, refresh worker running with 0 failures/timeouts). |
| `bitcoinuniverseio/index-atomicals` | `main` `786f4e74e6c4e9f70715273bf5d3c7794b83015b` (PR `#98`) | **LIVE** on `universe-indexers-2` (`:3043`, rollback `da5cab2dd8cca9058b8a5d01e1fda4663d0df294` preserved) | Deployed and active (2/2 CI green; adaptive `find_tickers` page-size halving running in production). |
| `bitcoinuniverseio/index-crc20` | `main` `06001b5fc887d22c5660378d4824816e79e35302` (PR `#3`) | Docker `universe-index-crc20:ee7bbca06001` (`:18620`, `synced: true`, `Up 9 days (healthy)`) | Competing native `universe-index-crc20.service` (15,384 Sled lock restarts) stopped and disabled; sole Docker Sled writer preserved intact. New `06001b5fc` image build and stop-then-start cutover awaits Codex immutable image verification. |
| `bitcoinuniverseio/index-dmt` | `main` `d340a403e028602b8bd0b66a7b06916b6f45a7cd` (PR `#35`) | **LIVE** on `universe-indexers-2` (`:3247`, rollback `72ead21fc03163cd0ef50a3da913459b29e4863a` preserved) | Deployed and active (`provider.state: scanning`, `lastError: null` on `/ready`; clean drain preserved checkpoint `919430`). |
| `bitcoinuniverseio/index-bitmap` | `main` `94b687fb0ebf856c71c3a3ea6c8bb625ef703fee` (PR `#40`, promoting PR `#38` + `#39`) | **LIVE** on `universe-indexers-2` (`:3220`, rollback `b8d3c5665fc0cb17e530095b5552c8ff2e8e67c1` preserved) | Deployed and active (`2/2 CI` green; `core-blocks` discovery with 8 MiB `getblock` bound and bounded Ord lag completing startup SQLite integrity verification). |
| `bitcoinuniverseio/backend-apis` | `main` `3078e153aa0a69c7957278e3a00e638b0fcd89ee` (PRs `#282` + `#283`) | **LIVE ZERO-DOWNTIME** on `universe-indexers-2` (`:3400` via passive candidate `:35427`; `/opt/universe-explorer/current-overlay` preserved for rollback) | Live verified on `https://explorer.bitcoinuniverse.io`: `releaseSha: 3078e153aa0a69c7957278e3a00e638b0fcd89ee`, `GET /api/v1/universe/receipt/:txid` HTTP 200 (`universe-transfer-receipt-v1`), contradiction TX `6fb976ab...` fixed (real PoW checkpoint `980441` + `baseInputs`/`baseOutputs`), misbound HTTP 200 rejected on `index-tap` (`:3012` ChainBloom) and `index-stamps` (`:3045` DMT). |
| `bitcoinuniverseio/mempool` | `develop` `faa98f9c1` + PR `#207` | Frontend & backend `a31ab6cc9` (`universe-indexers-2`); `dev.explorer.bitcoinuniverse.io` awaiting `#207` merge | `#205` (`a31ab6cc9`) live; `#207` pending passing CI -> merge to `develop` -> deploy `dev.explorer.bitcoinuniverse.io` -> promote `develop` to `main` -> zero-downtime deploy `explorer.bitcoinuniverse.io`. |

---

## 2. `index-crc20` Build Provenance, Image Identity & Shared Sled Safety

### Verified Live Container & Host Binary Provenance (Captured 2026-12-19 20:31Z on `universe-indexers-2`)
- **Live Docker container:** `universe-index-crc20` (Container ID `218400572fdc0028c90f05e0460259ea99f2a1e614aae47254f8e3729eac9064`, Created `2026-12-08T20:26:47Z`, Status `Up 9 days (healthy)`, `synced: true`, `state_commitment: 3f4fdb39b2779e2d703ac4a1d63cd4bbf9422b92cb8f651780ca2a5f7141918a`, `vault_evidence_contradictions: []`)
- **Live Docker image identity:**
  - Tag: `universe-index-crc20:ee7bbca06001`
  - RepoDigest / Image ID: `universe-index-crc20@sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f`
  - Image Created: `2026-10-12T23:33:56Z`
  - Volume Mount: `/var/lib/universe-index-crc20/universe-mainnet-v1:/app/data`
- **Legacy competing native unit (resolved):**
  - Unit: `universe-index-crc20.service` (`/usr/local/bin/precop-tusm-indexer`, SHA-256 `d5217dd5b505f9104caa2dfe9685ebc3156f33a2015562332031fae36c44de68`)
  - Contended on `/var/lib/universe-index-crc20/universe-mainnet-v1/state.db/db` (`Os { code: 11, kind: WouldBlock }`, restart counter `15384`). Stopped and disabled on `2026-12-19T20:33Z` while preserving the sole healthy Docker writer.

### Target Image Build & Cutover Contract (`06001b5fc`)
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

### Single-Writer Shared Storage Guard (CRITICAL)
- **NEVER launch a second `precop-tusm-indexer` process or container against `/var/lib/universe-index-crc20/universe-mainnet-v1` while the live writer is running.**
- Commit `06001b5fc` enforces graceful exit code `75` (`EX_TEMPFAIL`) on Sled lock contention instead of panicking or corrupting locks, but cutover MUST still follow strict stop-then-start order:
  1. Snapshot/record the live `/crc20/status` checkpoint height and hash plus current container image ID (`sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f`).
  2. Stop the live `universe-index-crc20` container cleanly (`docker stop`) and confirm zero `precop-tusm-indexer` processes hold `/var/lib/universe-index-crc20/universe-mainnet-v1/state.db/db`.
  3. Start the verified `06001b5fc` image against the same `/app/data` volume (zero destructive reset or reindex).
  4. Verify `GET /crc20/status` returns `lag: 0`, `rpc: ok`, and advancing tip height within 60 seconds.
- **Rollback:** Stop the new container, confirm `/app/data` lock is released, restart `universe-index-crc20@sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f`, and verify `/crc20/status`.

---

## 3. Service-Identity Preflight & Private Routing Evidence (Retained for Codex)

Live diagnostics on `universe-indexers-2` (`/etc/universe-explorer/overlay.env`) verified the exact misbindings now rejected cleanly by live overlay `3078e153a`:

1. **TAP (`index-tap`):** `overlay.env` points `index-tap` to `http://127.0.0.1:3012` (which on Dest B is `universe-chainbloom-live.service`), while real `universe-index-tap.service` runs on Dest A `127.0.0.1:3012` without a port forward in `universe-destB-to-destA-app-tunnel.service`. Codex private tunnel + `overlay.env` rebinding required before TAP returns HTTP 200 served.
2. **Stamps (`index-stamps`):** `overlay.env` points `index-stamps` to `http://127.0.0.1:3045` (which on Dest B is `universe-dmt-read-api.service`). No dedicated `index-stamps` unit is active on Dest B. Codex private authority activation + `overlay.env` rebinding required.
3. **Doge-TAP (`index-doge-tap`):** `overlay.env` points to `https://doge-tap.internal.bitcoinuniverse.io:3013`, which is absent from `/etc/hosts`, and `/etc/universe-explorer/doge-tap-ca.pem` (`SHA1 B2:85:33:34:CA:D4:AB:87:F5:0F:5A:81:33:B7:7A:CF:02:1F:0E:85`) does not match the self-signed cert served by `:3013` (`/etc/universe-doge-tap/tls.crt`, `SHA1 6C:F3:A3:CE:D8:4E:97:3E:2D:EC:BB:08:68:5D:54:53:5B:8C:4B:DA`). Codex private DNS/TLS trust alignment required.
4. **Full Ord (`universe-ord-029`, Dest A `:8383`) & Alkanes (`rockshrew_mono`, Dest B `:18350`):** Both are actively advancing without errors (`ord-029` indexing block `980536+`; `rockshrew_mono` committing block `896090+`). Do not interrupt or destructively reindex; `index-ordinals` (`:3218`, also awaiting `overlay.env` wiring), `index-block20` (`:3101`), `index-dust20` (`:3102`), and `index-alkanes` (`:3044`, checkpoint `923326`) will recover once upstream replay passes their checkpoints.

---

## 4. Cutover & Rollback Order

1. **Indexers first (read-preserving, zero destructive reindex):**
   - Deployed live with rollback preserved: `index-atomicals-nfts-and-realms` (`e8b7c3c9e`), `index-atomicals` (`786f4e74e`), `index-dmt` (`d340a403e`), `index-bitmap` (`94b687fb0`).
   - Competing native `universe-index-crc20.service` stopped/disabled; Docker `universe-index-crc20:ee7bbca06001` preserved intact awaiting `06001b5fc` image cutover.
2. **Overlay (`backend-apis` `3078e153a`):**
   - Completed zero-downtime blue/green handoff via passive candidate `:35427` and dynamic gateway route file `/var/lib/universe-explorer/overlay-route.json`, keeping `/opt/universe-explorer/current-overlay` intact for instant rollback.
3. **Explorer (`mempool` after `#207` merges to `develop` -> `dev` deploy -> `main` promotion -> production deploy):**
   - Publish `develop` to `https://dev.explorer.bitcoinuniverse.io` via `/usr/local/libexec/universe-dev-receive` and verify `universe-dev-release.txt`.
   - Promote `develop` -> `main` through protected PR checks and cut over `explorer.bitcoinuniverse.io` preserving prior release directory (`a31ab6cc9`) and systemd drop-in rollback copy (`20-release-a31ab6cc9.conf`).
   - Post-cutover live checks (desktop `1440px` and mobile `390px`, light & dark):
     - `/api/v1/backend-info` serves expected release commit.
     - `/api/v1/intelligence/quantum/pqsb` stays `status: complete`, `lagBlocks: 0`.
     - `/graphs/mining/hashrate-difficulty` renders full width (`>800px` canvas on `1440px` desktop).
     - `/pulse` renders immediately below header with zero blank state.
     - `/protocols` exits skeleton within 4 seconds with `0` broken images.
     - `/receipt/:txid` preserves confirmed transaction inclusion separately from incomplete asset proof.
4. **Rollback trigger & execution:**
   - Trigger rollback immediately on any 5xx spike, wrong-provider HTTP 200 acceptance, broken asset proof regression, or missing served release identity.
   - Restore prior systemd drop-in / release symlink / container image digest and reload gateway without touching database volumes.
