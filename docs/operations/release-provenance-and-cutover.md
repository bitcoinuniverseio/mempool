# Explorer Release Provenance, CRC20 Image Identity, Cutover, and Rollback Runbook

**Updated:** 2026-12-20T12:48:00Z  
**Scope:** Authorized release cutover for Bitcoin Universe Explorer (`explorer.bitcoinuniverse.io`), overlay (`backend-apis`), and first-party protocol indexers (`index-atomicals-nfts-and-realms`, `index-atomicals`, `index-crc20`, `index-dmt`, `index-bitmap`, `index-ordinals`, `index-tap`, `index-stamps`, `index-alkanes`, `index-doge-tap`, `index-zcash-metaprotocols`).

---

## 1. Merged Code vs. Live Running Revisions

Merged code on default branches differs from running revisions until authorized cutover is executed and served build identity is independently verified on each host. Directory presence alone never certifies rollback readiness.

| Repository | Verified Merged / Target Revision | Independently Verified Live Revision (2026-12-20 UTC) | Status & Live Evidence |
| :--- | :--- | :--- | :--- |
| `bitcoinuniverseio/index-atomicals-nfts-and-realms` | `main` `e8b7c3c9e758556e4a04aa71dbbd2066d4d82022` (PR `#105`) | Working dir matches `e8b7c3c9e` on `universe-indexers-1` (`:3014`); rollback backup preserved | Provider advanced (`980840 -> 980917`), while projection remained stale at `969052` with stale health and checkpoint `503`. Inspect lease, observation, and commit failures before any replay; verify binary digest before cutover. |
| `bitcoinuniverseio/index-atomicals` | `main` `786f4e74e6c4e9f70715273bf5d3c7794b83015b` (PR `#98`) | Working dir matches `786f4e74e` on `universe-indexers-2` (`:3043`); rollback `da5cab2dd` preserved | Merged with green CI (adaptive `find_tickers` halving); live `get_holders` / RPC timeouts still require bounded reader latency proof and RPC capacity relief. |
| `bitcoinuniverseio/index-crc20` | `main` `06001b5fc887d22c5660378d4824816e79e35302` (PR `#3`) | Docker `universe-index-crc20:ee7bbca06001` (`sha256:64816f83...`, `:18620`, sole Sled lock) | Competing native `universe-index-crc20.service` inactive/disabled; second created container on shared mount remains stopped. Immutable `06001b5fc` image/sidecar digest, Sled restore drill, and explicit maintenance approval required before fenced stop-then-start. |
| `bitcoinuniverseio/index-dmt` | `main` `d340a403e028602b8bd0b66a7b06916b6f45a7cd` (PR `#35`) | Working dir matches `d340a403e` on `universe-indexers-2` (`:3247`); rollback `72ead21fc` preserved | Checkpoint at `919430`; requires verified binary digest and durable advancing scan proof across blocks. |
| `bitcoinuniverseio/index-bitmap` | `main` `94b687fb0ebf856c71c3a3ea6c8bb625ef703fee` (PR `#40`) | Working dir matches `94b687fb0` on `universe-indexers-2` (`:3220`); rollback `b8d3c5665` preserved | Matched `ord-029` at `980541` with matching block-height reference hash; advancing alongside bounded `ord-029` catch-up. |
| `bitcoinuniverseio/backend-apis` | `main` `79c26e49b400b01662ceb10db8bf96016cdc2716` (PRs `#282`, `#283`, `#284`) | **LIVE** on `universe-indexers-2` (`:3400`, process matches `79c26e49b`; prior `3078e153a` directory retained, older `50e20af91` marker requires unit/artifact hash reconciliation) | Live receipt `6fb976ab...` answers HTTP `200` (`0.68-3.02s`, confirmed at `767430`, `10000` in / `9678` out / `322` sats fee, `HOLD_PENDING_STRUCTURAL_ENVELOPE`, 4 unresolved Ord/Atomicals entries, `complete: false`). Misbound HTTP `200` rejected on TAP/ChainBloom and Stamps/DMT. |
| `bitcoinuniverseio/mempool` | `develop` `54cecf760d` (`#210-#218`) + open PR `#207` (preserve separate PR `#219` `f31048bff7`) | Served frontend `f31048bff` (`#219`), served backend `a31ab6cc9` (`#205`), prior `b1aca1398` directory preserved; **no `#207` deployment proved** | Use local production-shaped verification (no retired staging hosts), then protected `develop -> main` merge through genuine required CI checks and separately authorized production cutover. |

---

## 2. `index-crc20` Build Provenance, Image Identity & Shared Sled Safety

### Verified Live Container & Host Binary Provenance (`universe-indexers-2`)
- **Live Docker container:** `universe-index-crc20` (`universe-index-crc20:ee7bbca06001`, image digest `sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f`, volume mount `/var/lib/universe-index-crc20/universe-mainnet-v1:/app/data`, sole Sled write lock).
- **Competing definitions (fenced):**
  - Native `universe-index-crc20.service` inactive and disabled.
  - Second created Docker container sharing the same mount remains stopped; never activate both simultaneously.
  - Latest logs still showed intermittent RPC transport errors despite matching tip hashes.

### Target Image Build & Cutover Contract (`06001b5fc`)
- **Source revision:** `bitcoinuniverseio/index-crc20` `main` `06001b5fc887d22c5660378d4824816e79e35302`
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
- Require an isolated Sled restore drill (manifest, digest, native open, counts, durable hash, replay, measured RPO/RTO) and explicit maintenance approval before executing stop-then-start:
  1. Record live `/crc20/status` checkpoint height and hash plus current container digest (`sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f`).
  2. Stop the live `universe-index-crc20` container cleanly (`docker stop`) and verify zero open file locks on `/var/lib/universe-index-crc20/universe-mainnet-v1/state.db/db`.
  3. Start the verified `06001b5fc` image against the same `/app/data` volume (zero destructive reset or reindex).
  4. Verify one lock holder, matching checkpoint hash, `lag: 0`, and advancing reads across new blocks.
- **Rollback:** Stop candidate before restoring compatible prior image (`sha256:64816f83...`) and compatible state snapshot.

---

## 3. Private Host & External Owner Dependencies (Retained for Codex)

1. **Shared RPC Relay Capacity (`universe-indexers-1`):** Relay restart count rose to `33` with two OOM matches and memory reaching `1.85 GiB / 2.00 GiB` alongside elevated Dest A I/O pressure. Coordinate one diagnostic owner with Inscribe, Core, and Wallet; preserve the five-second CPU allocator, 25% per-consumer ceiling, 20-30% critical RPC reserve, and >=20% disk floor.
2. **TAP (`index-tap`), Stamps (`index-stamps`), and B `:38323/:38324`:**
   - Dest A TAP `:38320` is ready (`401` without bearer expected), while Dest B `:3012` is ChainBloom. Keep wrong-provider rejection until an approved dedicated tunnel and authenticated identity are verified with positive and negative controls.
   - Dest B `:3045` serves DMT shape. Bind genuine Stamps only after independent authority attestation.
   - Verify `:38323/:38324` listeners and contracts before routing.
3. **Dogecoin Replay & Doge-TAP Trust (`universe-indexers-2`):**
   - `universe-tap-doge-replay` (`:38393`) stuck at `5626925` (`drc20` disabled) because runtime-selected files in `9246c7c` are absent on disk. Independently verified pinned Git inputs (145,006 entries each):
     - `starting_sats.json` SHA-256 `fef6828a14362f71b7af4492c835e63be06e5690c1d7d61916e64d409fc070ed`
     - `subsidies.json` SHA-256 `0c43e3ac28a582fe290c898d93235aa59b6a88c2d85473e60fbc91eca084f0a9`
   - After backup, compatibility, ownership, and explicit write approval, Codex stages files atomically, tests isolated `5626925 -> 5626927` replay, then performs controlled single-writer recovery.
   - Separately diagnose `index-doge-tap#24` distributed reader timeout, `:38317` disconnect, missing private DNS name, and TLS verify code `18` without disabling TLS or rotating secrets.
4. **Full Ord (`:38387` at `980541`), Names (`503 ord_media_type`), Alkanes (`923326` / `rockshrew_mono`), Ordinals (`:38218` at `979261`), and Doginals Reindex:** Never interrupt active syncs (`rockshrew_mono`, `uw-ord-dogecoin-reindex`, `ord-029`). Inspect failed log context and resume bounded contiguous indexing once shared RPC/IO pressure is bounded.
5. **Backups, Isolated Restore, B2 Media, Alert Delivery, and Wallet `#399`:**
   - Historical `INDEXERS.md` snapshots (`f6388485`, `b2a492ee`) and release directories do not certify current recoverability. Obtain dated isolated restore drills (manifest, digest, native open, counts, durable hash, replay, measured RPO/RTO, rollback drill) per affected store.
   - Verify original B2 object digest and cache invalidation separately for token media (`c71411b6...`).
   - Obtain approved non-delivering synthetic alert receipt, deduplication, and clear proof before promoting P2 alerts.
   - Keep Wallet `#399` scope approval and Chrome Web Store publisher actions (`2.0.22` published, `2.0.23` pending review) with Codex/Wallet owner.

---

## 4. Cutover & Rollback Order (No Retired Staging)

1. **Local Production-Shaped Verification:** Serve the sealed production build locally via `scripts/universe/gateway.mjs` against isolated fixtures and verify desktop (`1440`, `1360`, `1280`) and mobile (`430`, `390x844`, `320x667`, `844x390`) routes, contrast, forced colors, 200% zoom, and positive/true-empty/partial/outage controls. Do not use retired staging hosts.
2. **Protected Git Flow (`develop -> main`):** Merge PR `#207` into `develop` only after genuine required protected checks pass on the exact head (preserving PR `#219` `ux/pulse-fast-lane` work without double-applying), then promote `develop -> main` through protected checks.
3. **Authorized Zero-Downtime Production Cutover:**
   - Warm candidate release alongside live service, verify `config.js`, main chunk digest, `/api/v1/backend-info`, overlay `releaseSha`, manifest, cache `MISS/HIT`, and WS upgrade before swapping.
   - Verify on live desktop (`1440px`, `1360px`) and mobile (`390px`) in light and dark modes:
     - `/api/v1/backend-info` and `/resources/config.js` serve expected release commits.
     - `/api/v1/intelligence/quantum/pqsb` remains `complete`, `lagBlocks: 0`, advancing with BTC tip.
     - `/graphs/mining/hashrate-difficulty` renders full width (`>800px` canvas on `1440px` desktop).
     - `/pulse`, `/tx/push`, `/dogecoin`, `/zcash`, `/protocols` render settled content with `0` broken images.
     - Transaction `6fb976ab...` and `/receipt/6fb976ab...` preserve confirmed base inclusion separately from visible incomplete asset evidence (zero silent hiding of partial results).
4. **Rollback Trigger & Execution:**
   - Roll back immediately on wrong release root, 5xx spike, wrong-provider HTTP `200`, silent false-empty/false-complete asset proof regression, blank page, saturation, or latency breach.
   - Restore prior verified systemd drop-in, release root, or container digest and verify health without touching database volumes.
