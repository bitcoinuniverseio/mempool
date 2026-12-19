#!/usr/bin/env node
/**
 * Complete 39-entry Protocol Crosswalk Generator and Verifier.
 *
 * Reconciles:
 * - All 39 pinned live registry entries in docs/protocols/PROTOCOL-COVERAGE.json
 * - The 36 active target registry entries in backend-apis (1.1.0)
 * - The 3 governance-retired entries (anima, patina, tandem)
 * - Additional first-party explorer/wallet protocol surfaces (crc20, op20, wildkin,
 *   ark, liquid, bitcoin-staking, stratum-v2, utreexo)
 * - Exact live baseline state (2026-12-19), owning repositories, and PR / Codex handoff status.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');

export const RETIRED_PROTOCOLS = new Set(['anima', 'patina', 'tandem']);

export const PROTOCOL_CLASSIFICATION = {
  ordinals: {
    ownerRepo: 'bitcoinuniverseio/index-ordinals',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'index-ordinals active on Dest B with indexer_lag_or_fork while full ord catches up (371 blocks behind); unconfigured in overlay.env',
    repairAction: 'Let full ord finish catch-up; wire index-ordinals into overlay.env (Codex host gate)',
  },
  rare_sats: {
    ownerRepo: 'bitcoinuniverseio/index-ordinals',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'Depends on full ord catch-up and index-ordinals authority readiness',
    repairAction: 'Re-verify after full ord reaches tip (Codex host gate)',
  },
  names: {
    ownerRepo: 'bitcoinuniverseio/index-ordinals',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'HTTP 502 on activity feed during baseline; depends on ord/names authority',
    repairAction: 'Verify upstream route after ord catch-up (Codex host gate)',
  },
  bitmap: {
    ownerRepo: 'bitcoinuniverseio/index-ordinals',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'HTTP 502 on activity feed during baseline; depends on ord/bitmap authority',
    repairAction: 'Verify upstream route after ord catch-up (Codex host gate)',
  },
  unat: {
    ownerRepo: 'bitcoinuniverseio/index-dmt',
    disposition: 'host-investigation-codex',
    baseline20261219: 'Depends on DMT/UNAT indexer at 919030',
    repairAction: 'Inspect index-dmt provider_state.last_error on Dest B (Codex host gate)',
  },
  runes: {
    ownerRepo: 'bitcoinuniverseio/ord',
    disposition: 'healthy-served',
    baseline20261219: 'ord-runes at chain tip 980812; verified read-only and receipt verdict coverage',
    repairAction: 'Maintain tip sync; transfer verdict + receipt integrated in backend-apis PR #282',
  },
  alkanes: {
    ownerRepo: 'bitcoinuniverseio/index-alkanes',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify index-alkanes upstream health and overlay.env binding (Codex host gate)',
  },
  mezcal: {
    ownerRepo: 'bitcoinuniverseio/index-mezcal',
    disposition: 'healthy-served',
    baseline20261219: 'Activity feed returned HTTP 200 served during baseline',
    repairAction: 'Verified healthy baseline control',
  },
  stamps: {
    ownerRepo: 'bitcoinuniverseio/index-stamps',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify index-stamps upstream on Dest B and overlay.env routing (Codex host gate)',
  },
  src20: {
    ownerRepo: 'bitcoinuniverseio/index-stamps',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Shared stamps/src20/src101 upstream verification (Codex host gate)',
  },
  src101: {
    ownerRepo: 'bitcoinuniverseio/index-stamps',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Shared stamps/src20/src101 upstream verification (Codex host gate)',
  },
  atomicals_nft: {
    ownerRepo: 'bitcoinuniverseio/index-atomicals-nfts-and-realms',
    disposition: 'code-repaired-plus-host-rpc',
    baseline20261219: 'Stuck at 969052 with non-PoW state digest a45140af... leaked as blockHash and lag drift 11689 vs 11760',
    repairAction: 'Code fixed in index-atomicals-nfts-and-realms PR #105 (CI green) + backend-apis PR #282; restore Atomicals ElectrumX :8081 RPC on Dest A (Codex)',
  },
  realms: {
    ownerRepo: 'bitcoinuniverseio/index-atomicals-nfts-and-realms',
    disposition: 'code-repaired-plus-host-rpc',
    baseline20261219: 'Shared Atomicals NFT/Realms authority stuck at 969052',
    repairAction: 'Code fixed in PR #105 + backend-apis PR #282; restore Atomicals ElectrumX :8081 (Codex)',
  },
  subrealms: {
    ownerRepo: 'bitcoinuniverseio/index-atomicals-nfts-and-realms',
    disposition: 'code-repaired-plus-host-rpc',
    baseline20261219: 'Shared Atomicals NFT/Realms authority stuck at 969052',
    repairAction: 'Code fixed in PR #105 + backend-apis PR #282; restore Atomicals ElectrumX :8081 (Codex)',
  },
  arc20: {
    ownerRepo: 'bitcoinuniverseio/index-atomicals',
    disposition: 'host-rpc-codex',
    baseline20261219: 'atomicals-arc20 (:38043) failing with Atomicals RPC timed out after bounded retries',
    repairAction: 'Restore Atomicals ElectrumX :8081 RPC health on Dest A (Codex)',
  },
  op_return: {
    ownerRepo: 'bitcoinuniverseio/index-op-return',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed; distinct from OP20 and OP_NAMES',
    repairAction: 'Verify index-op-return service and overlay routing (Codex)',
  },
  op_names: {
    ownerRepo: 'bitcoinuniverseio/index-op-names',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed; distinct from OP_RETURN and OP20',
    repairAction: 'Verify index-op-names service and overlay routing (Codex)',
  },
  op_inscriptions: {
    ownerRepo: 'bitcoinuniverseio/index-op-inscriptions',
    disposition: 'healthy-served',
    baseline20261219: 'Verified read-only in pinned contract',
    repairAction: 'Maintain tip sync and monitor via P2 synthetic checks',
  },
  op_drop: {
    ownerRepo: 'bitcoinuniverseio/index-op-drop',
    disposition: 'healthy-served',
    baseline20261219: 'Activity feed returned HTTP 200 served during baseline',
    repairAction: 'Verified healthy baseline control',
  },
  drops: {
    ownerRepo: 'bitcoinuniverseio/index-drops',
    disposition: 'healthy-served',
    baseline20261219: 'Activity feed returned HTTP 200 served during baseline',
    repairAction: 'Verified healthy baseline control',
  },
  brc20: {
    ownerRepo: 'bitcoinuniverseio/index-brc20',
    disposition: 'host-config-codex',
    baseline20261219: 'Activity feed returned unconfigured HTTP 200',
    repairAction: 'Wire index-brc20 authority URL and credentials in overlay.env (Codex)',
  },
  tap: {
    ownerRepo: 'bitcoinuniverseio/index-tap',
    disposition: 'host-config-codex',
    baseline20261219: 'index-tap (:38320) is HTTP 200 ready:true on /ready, but /token-explorer/tap returns HTTP 401 Bearer authentication required',
    repairAction: 'Fix bearer token mismatch in overlay.env on universe-indexers-2 (Codex)',
  },
  dmt: {
    ownerRepo: 'bitcoinuniverseio/index-dmt',
    disposition: 'host-investigation-codex',
    baseline20261219: 'SQLite checkpoint at 919030 with repeated failure log entries; code fail-closed on ord-tap export',
    repairAction: 'Inspect provider_state.last_error and ord-tap writer export (:3333/:39091) on Dest B (Codex)',
  },
  dust20: {
    ownerRepo: 'bitcoinuniverseio/index-dust20',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify dust20 upstream service and overlay routing (Codex)',
  },
  block20: {
    ownerRepo: 'bitcoinuniverseio/index-block20',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify block20 upstream service and overlay routing (Codex)',
  },
  chainbloom: {
    ownerRepo: 'bitcoinuniverseio/index-chainbloom',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify chainbloom upstream service and overlay routing (Codex)',
  },
  patina: {
    ownerRepo: 'governance-retired',
    disposition: 'retired-governance',
    baseline20261219: 'Removed from backend-apis registry 1.1.0 (39 -> 36 active)',
    repairAction: 'Preserved in crosswalk with explicit retirement proof; never silently omitted',
  },
  witness_circles: {
    ownerRepo: 'bitcoinuniverseio/index-witness-circles',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify witness-circles upstream service and overlay routing (Codex)',
  },
  tandem: {
    ownerRepo: 'governance-retired',
    disposition: 'retired-governance',
    baseline20261219: 'Removed from backend-apis registry 1.1.0 (39 -> 36 active)',
    repairAction: 'Preserved in crosswalk with explicit retirement proof; never silently omitted',
  },
  cat20: {
    ownerRepo: 'bitcoinuniverseio/index-cat20',
    disposition: 'host-config-codex',
    baseline20261219: 'Activity feed returned unconfigured HTTP 200 (fractal chain)',
    repairAction: 'Wire Fractal CAT20 authority config in overlay.env when enabled (Codex)',
  },
  ordex: {
    ownerRepo: 'bitcoinuniverseio/index-ordex',
    disposition: 'host-investigation-codex',
    baseline20261219: 'HTTP 502 on activity feed during baseline',
    repairAction: 'Verify ordex upstream service and overlay routing (Codex)',
  },
  anima: {
    ownerRepo: 'governance-retired',
    disposition: 'retired-governance',
    baseline20261219: 'Removed from backend-apis registry 1.1.0 (39 -> 36 active)',
    repairAction: 'Preserved in crosswalk with explicit retirement proof; never silently omitted',
  },
  doginals: {
    ownerRepo: 'bitcoinuniverseio/ord-dogecoin',
    disposition: 'code-repaired-plus-active-sync',
    baseline20261219: 'Dogecoin mempool tx fallback repaired in backend-apis PR #282; verify ord-dogecoin sync',
    repairAction: 'Preserve active ord-dogecoin sync; deploy backend-apis PR #282',
  },
  drc20: {
    ownerRepo: 'bitcoinuniverseio/index-doge-drc20',
    disposition: 'host-config-codex',
    baseline20261219: 'tap-doge replay running with drc20_index: false',
    repairAction: 'Verify DRC20 indexing config after tap-doge replay completes (Codex)',
  },
  tap_doge: {
    ownerRepo: 'bitcoinuniverseio/index-doge-tap',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'tap-doge replay active at 5626925 (878,242 behind tip); index-doge-tap (:38317) closes connection; activity feed unconfigured HTTP 200',
    repairAction: 'Preserve active replay; inspect index-doge-tap (:38317) and wire overlay.env (Codex)',
  },
  dunes: {
    ownerRepo: 'bitcoinuniverseio/ord-dogecoin',
    disposition: 'active-sync-and-host-config',
    baseline20261219: 'Depends on Dogecoin ord/dunes authority readiness',
    repairAction: 'Verify dunes feed and detail readback after sync (Codex)',
  },
  zerdinals: {
    ownerRepo: 'bitcoinuniverseio/index-zcash-metaprotocols',
    disposition: 'code-repaired',
    baseline20261219: 'Cursor/after/order forwarding missing on /api/v1/zcash/protocols/zerdinals (EXP-WEB-046) and address readiness flapped on shielded tx 0',
    repairAction: 'Repaired in backend-apis PR #282 (controller, client, descriptor, and multi-tx Zcash probe)',
  },
  zrunes: {
    ownerRepo: 'bitcoinuniverseio/index-zcash-metaprotocols',
    disposition: 'code-repaired',
    baseline20261219: 'Verified read-only; Zcash address readiness probe hardened in backend-apis PR #282',
    repairAction: 'Deploy backend-apis PR #282',
  },
  zrc20: {
    ownerRepo: 'bitcoinuniverseio/index-zcash-metaprotocols',
    disposition: 'code-repaired',
    baseline20261219: 'Verified read-only (offset pagination); Zcash dialects and probe hardened in backend-apis PR #282',
    repairAction: 'Deploy backend-apis PR #282',
  },
};

export const ADDITIONAL_CAPABILITY_AND_WALLET_SURFACES = [
  {
    id: 'crc20',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/index-crc20',
    category: 'first-party-protocol',
    disposition: 'code-repaired-plus-host-fencing',
    note: 'Chunked prevout RPC batching + graceful Sled lock exit (75) repaired in index-crc20 PR #3; duplicate container mount fencing on Dest B remains Codex host gate.',
  },
  {
    id: 'op20',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/index-op20',
    category: 'wallet-and-explorer-intent',
    disposition: 'distinct-protocol-mapped',
    note: 'Distinct OP20 protocol; explicitly separated from op_return and op_names in crosswalk.',
  },
  {
    id: 'wildkin',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/index-wildkin',
    category: 'capability-v2-surface',
    disposition: 'tracked-unconfigured',
    note: 'Tracked in Universe explorer capability surfaces; remains honestly unavailable until pinned authority is configured.',
  },
  {
    id: 'ark',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/mempool',
    category: 'capability-v2-surface',
    disposition: 'native-view-present',
    note: 'Ark batch/operator/VTXO native evidence views present in frontend/src/app/universe/ark.',
  },
  {
    id: 'liquid',
    chain: 'liquid',
    ownerRepo: 'bitcoinuniverseio/mempool',
    category: 'capability-v2-surface',
    disposition: 'native-view-present',
    note: 'Liquid observatory views present in frontend/src/app/universe/liquid-observatory.',
  },
  {
    id: 'bitcoin_staking',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/mempool',
    category: 'capability-v2-surface',
    disposition: 'native-view-present',
    note: 'Bitcoin staking finality and slashing observatory mounted under /protocols/bitcoin-staking.',
  },
  {
    id: 'stratum_v2',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/mempool',
    category: 'capability-v2-surface',
    disposition: 'native-view-present',
    note: 'Stratum V2 templates and job declaration surfaces present in frontend/src/app/universe/stratum-v2.',
  },
  {
    id: 'utreexo',
    chain: 'bitcoin',
    ownerRepo: 'bitcoinuniverseio/mempool',
    category: 'capability-v2-surface',
    disposition: 'tracked-unconfigured',
    note: 'Utreexo roots evidence surface preserves independent Core checkpoints without fabricating accumulator coverage.',
  },
];

export function buildProtocolCrosswalk(coverageDoc) {
  const pinned = coverageDoc.protocols || [];
  const entries = pinned.map((p) => {
    const meta = PROTOCOL_CLASSIFICATION[p.id];
    if (!meta) {
      throw new Error(`Missing crosswalk classification for pinned protocol "${p.id}"`);
    }
    const retired = RETIRED_PROTOCOLS.has(p.id);
    return {
      id: p.id,
      chain: p.chain,
      family: p.family,
      pinnedReleaseStatus: p.releaseStatus,
      activeInRegistryV110: !retired,
      retiredGovernance: retired,
      ownerRepo: meta.ownerRepo,
      disposition: meta.disposition,
      baseline20261219: meta.baseline20261219,
      repairAction: meta.repairAction,
    };
  });

  const activeCount = entries.filter((e) => e.activeInRegistryV110).length;
  const retiredCount = entries.filter((e) => e.retiredGovernance).length;

  return {
    schemaVersion: 'universe-protocol-crosswalk-v1',
    generatedFromPinnedCoverage: 'docs/protocols/PROTOCOL-COVERAGE.json',
    summary: {
      pinnedLiveRegistryCount: entries.length,
      activeTargetRegistryCount: activeCount,
      retiredGovernanceCount: retiredCount,
      retiredIds: [...RETIRED_PROTOCOLS].sort(),
      additionalSurfacesCount: ADDITIONAL_CAPABILITY_AND_WALLET_SURFACES.length,
      totalReconciledSurfaces: entries.length + ADDITIONAL_CAPABILITY_AND_WALLET_SURFACES.length,
    },
    registryEntries: entries,
    additionalSurfaces: ADDITIONAL_CAPABILITY_AND_WALLET_SURFACES,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const coveragePath = resolve(REPO_ROOT, 'docs/protocols/PROTOCOL-COVERAGE.json');
  const outPath = resolve(REPO_ROOT, 'docs/operations/protocol-crosswalk.json');
  const coverageDoc = JSON.parse(readFileSync(coveragePath, 'utf8'));
  const crosswalk = buildProtocolCrosswalk(coverageDoc);
  const serialized = JSON.stringify(crosswalk, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    const existing = readFileSync(outPath, 'utf8');
    if (existing !== serialized) {
      console.error('docs/operations/protocol-crosswalk.json is out of date. Run node scripts/universe/protocol-crosswalk.mjs');
      process.exit(1);
    }
    console.log(
      `Protocol crosswalk verified: ${crosswalk.summary.pinnedLiveRegistryCount} pinned -> ${crosswalk.summary.activeTargetRegistryCount} active + ${crosswalk.summary.retiredGovernanceCount} retired + ${crosswalk.summary.additionalSurfacesCount} additional surfaces.`,
    );
  } else {
    writeFileSync(outPath, serialized, 'utf8');
    console.log(`Wrote ${outPath} (${crosswalk.summary.totalReconciledSurfaces} total reconciled surfaces).`);
  }
}
