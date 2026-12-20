#!/usr/bin/env node
/**
 * P2 Privacy-Safe Synthetic Authority Monitor & Correlated Failure Deduplicator.
 *
 * Detects sustained protocol/authority divergence within two polling windows:
 * - node-green-feed-broken: chain tip is advancing while a protocol feed fails or returns unconfigured-200
 * - cache-drift: public cached response lags or diverges from direct authority checkpoint
 * - checkpoint-divergence: authority checkpoint hash fails PoW format or disagrees with node hash / exceeds lag threshold
 * - false-empty-control: rotating public positive control fixture returns zero without incomplete/degraded flag
 *
 * Correlation & flapping controls:
 * - Deduplicates all concurrent failures sharing (chain, rootDependency, epoch) into 1 incident.
 * - Keeps distinct root dependencies as independent incidents.
 * - Requires 2 consecutive divergent polling windows to open/page an incident (transient 1-window flickers never page).
 * - Requires 2 consecutive healthy polling windows to close an open incident.
 * - Strictly excludes customer identifiers, addresses, IP hashes, tokens, and secrets.
 */

import { createHash } from 'node:crypto';

export const DEFAULT_OPEN_THRESHOLD = 2;
export const DEFAULT_CLOSE_THRESHOLD = 2;
export const BITCOIN_POW_HASH_RE = /^0{8,}[0-9a-f]{56}$/i;
const SENSITIVE_KEY_RE = /(token|secret|password|authorization|cookie|xpub|customer|user|email|ip|phone)/i;
const ADDRESS_VALUE_RE = /\b(bc1[a-z0-9]{25,90}|tb1[a-z0-9]{25,90}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}|t1[1-9A-HJ-NP-Za-km-z]{33}|zs1[a-z0-9]{70,90})\b/g;

/**
 * Evaluates a single synthetic probe sample against public positive and true-empty controls.
 * Returns zero or more structured divergence signals without including any private data.
 */
export function evaluateSyntheticProbe(probe) {
  const signals = [];
  const chain = String(probe.chain || 'bitcoin').toLowerCase();
  const protocol = String(probe.protocol || 'unknown').toLowerCase();
  const rootDependency = String(probe.rootDependency || probe.authorityId || protocol);
  const epoch = String(probe.epoch || 'default');
  const maxLag = Number.isFinite(probe.maxLagBlocks) ? probe.maxLagBlocks : 6;

  // 1. Node green while protocol activity feed is broken (5xx or unconfigured HTTP 200)
  if (probe.nodeHealthy === true) {
    if (typeof probe.feedHttpStatus === 'number' && probe.feedHttpStatus >= 500) {
      signals.push({
        kind: 'node-green-feed-broken',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: `Node is healthy while feed returned HTTP ${probe.feedHttpStatus}.`,
      });
    } else if (probe.feedConfigured === false) {
      signals.push({
        kind: 'node-green-feed-broken',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: 'Node is healthy while protocol feed reports unconfigured.',
      });
    }
  }

  // 2. Checkpoint hash / lag divergence
  if (probe.authorityCheckpoint) {
    const { height, hash } = probe.authorityCheckpoint;
    if (chain === 'bitcoin' && typeof hash === 'string' && hash.length > 0 && !BITCOIN_POW_HASH_RE.test(hash)) {
      signals.push({
        kind: 'checkpoint-divergence',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: 'Authority checkpoint hash does not match Bitcoin PoW block hash format.',
      });
    }
    if (
      typeof probe.expectedBlockHashAtHeight === 'string' &&
      typeof hash === 'string' &&
      hash.length > 0 &&
      hash.toLowerCase() !== probe.expectedBlockHashAtHeight.toLowerCase()
    ) {
      signals.push({
        kind: 'checkpoint-divergence',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: `Authority checkpoint hash at height ${height} disagrees with chain block hash.`,
      });
    }
    if (
      typeof probe.nodeTipHeight === 'number' &&
      typeof height === 'number' &&
      probe.nodeTipHeight - height > maxLag
    ) {
      signals.push({
        kind: 'checkpoint-divergence',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: `Authority height ${height} lags node tip ${probe.nodeTipHeight} by ${probe.nodeTipHeight - height} blocks (limit ${maxLag}).`,
      });
    }
  }

  // 3. Cache drift between public edge response and direct authority
  if (
    probe.publicCachedCheckpoint &&
    probe.authorityCheckpoint &&
    typeof probe.publicCachedCheckpoint.height === 'number' &&
    typeof probe.authorityCheckpoint.height === 'number'
  ) {
    const drift = Math.abs(probe.authorityCheckpoint.height - probe.publicCachedCheckpoint.height);
    const maxCacheDrift = Number.isFinite(probe.maxCacheDriftBlocks) ? probe.maxCacheDriftBlocks : 2;
    if (
      drift > maxCacheDrift ||
      (probe.publicCachedCheckpoint.height === probe.authorityCheckpoint.height &&
        probe.publicCachedCheckpoint.hash &&
        probe.authorityCheckpoint.hash &&
        probe.publicCachedCheckpoint.hash !== probe.authorityCheckpoint.hash)
    ) {
      signals.push({
        kind: 'cache-drift',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: `Public cached checkpoint (${probe.publicCachedCheckpoint.height}) drifted from authority (${probe.authorityCheckpoint.height}).`,
      });
    }
  }

  // 4. False-empty control (known positive public control fixture returns empty without incomplete flag)
  if (
    probe.positiveControl &&
    probe.positiveControl.expectedNonEmpty === true &&
    probe.positiveControl.observedCount === 0 &&
    probe.positiveControl.markedIncomplete !== true
  ) {
    signals.push({
      kind: 'false-empty-control',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: 'Known positive public fixture returned zero results without marking incomplete.',
    });
  }

  // 5. True-empty control unexpectedly non-empty (parser corruption / cross-contamination)
  if (
    probe.trueEmptyControl &&
    probe.trueEmptyControl.expectedEmpty === true &&
    typeof probe.trueEmptyControl.observedCount === 'number' &&
    probe.trueEmptyControl.observedCount > 0
  ) {
    signals.push({
      kind: 'checkpoint-divergence',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: `True-empty public control fixture unexpectedly returned ${probe.trueEmptyControl.observedCount} items.`,
    });
  }

  // 6. Wrong-provider detection even on HTTP 200 (e.g., TAP -> ChainBloom, Stamps -> DMT)
  if (probe.serviceIdentity) {
    const expectedService = String(probe.serviceIdentity.expectedService || '').trim().toLowerCase();
    const observedService = String(probe.serviceIdentity.observedService || '').trim().toLowerCase();
    const expectedProtocol = String(probe.serviceIdentity.expectedProtocol || protocol).trim().toLowerCase();
    const observedProtocol = String(probe.serviceIdentity.observedProtocol || '').trim().toLowerCase();
    const serviceMismatch =
      expectedService.length > 0 &&
      observedService.length > 0 &&
      observedService !== expectedService &&
      !observedService.startsWith(`${expectedService}-`);
    const protocolMismatch =
      expectedProtocol.length > 0 &&
      observedProtocol.length > 0 &&
      observedProtocol !== expectedProtocol;
    if (serviceMismatch || protocolMismatch) {
      signals.push({
        kind: 'wrong-provider-http-200',
        chain,
        protocol,
        rootDependency,
        epoch,
        detail: `Wrong provider answered HTTP ${probe.feedHttpStatus ?? 200} for ${expectedProtocol}: observed service=${observedService || 'unknown'} protocol=${observedProtocol || 'unknown'}.`,
      });
    }
  }

  // 7. DNS / TLS / slow or absent upstream transport errors
  if (typeof probe.transportErrorCode === 'string' && probe.transportErrorCode.trim().length > 0) {
    signals.push({
      kind: 'transport-dns-tls',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: `Authority transport failed with ${probe.transportErrorCode.trim()}.`,
    });
  }

  // 8. B2 media integrity / storage availability checks
  if (
    probe.mediaIntegrity &&
    (probe.mediaIntegrity.storageAvailable === false || probe.mediaIntegrity.digestMatched === false)
  ) {
    signals.push({
      kind: 'media-integrity',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail:
        probe.mediaIntegrity.digestMatched === false
          ? 'Media object digest disagreed with its declared content hash.'
          : 'Media object storage (B2) reported unavailable.',
    });
  }

  // 9. Stale observation / expired checkpoint freshness
  if (
    typeof probe.observedAgeSeconds === 'number' &&
    typeof probe.maxAgeSeconds === 'number' &&
    probe.observedAgeSeconds > probe.maxAgeSeconds
  ) {
    signals.push({
      kind: 'stale-data',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: `Authority observation is stale (${probe.observedAgeSeconds}s > ${probe.maxAgeSeconds}s).`,
    });
  }

  // 10. Broken WebSocket live feed while node is healthy
  if (
    probe.wsStatus &&
    (probe.wsStatus.upgradeHttpStatus !== 101 || probe.wsStatus.heartbeatTimedOut === true)
  ) {
    signals.push({
      kind: 'ws-broken',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: probe.wsStatus.heartbeatTimedOut
        ? 'Live WebSocket heartbeat timed out without recovery.'
        : `Live WebSocket upgrade failed with HTTP ${probe.wsStatus.upgradeHttpStatus ?? 'error'}.`,
    });
  }

  // 11. Contradictory readiness (ready=true alongside stale/degraded/unreachable status)
  if (
    probe.reportedReady === true &&
    typeof probe.reportedStatus === 'string' &&
    probe.reportedStatus.trim().length > 0 &&
    probe.reportedStatus.trim().toLowerCase() !== 'ready'
  ) {
    signals.push({
      kind: 'contradictory-readiness',
      chain,
      protocol,
      rootDependency,
      epoch,
      detail: `Authority reported ready=true alongside contradictory status=${probe.reportedStatus.trim().toLowerCase()}.`,
    });
  }

  return signals;
}

/**
 * Computes the correlation key `(chain, rootDependency, epoch)` so all
 * downstream failures caused by a single shared root collapse into 1 incident.
 */
export function correlationKey(signal) {
  return `${signal.chain}::${signal.rootDependency}::${signal.epoch}`;
}

export function incidentIdForKey(key) {
  return 'inc_' + createHash('sha256').update(key).digest('hex').slice(0, 12);
}

/**
 * Strips any accidental sensitive keys or address strings so emitted alert
 * payloads remain strictly privacy-safe.
 */
export function sanitizeAlertPayload(value) {
  if (typeof value === 'string') {
    return value.replace(ADDRESS_VALUE_RE, '[REDACTED_ADDR]');
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeAlertPayload);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = sanitizeAlertPayload(v);
    }
    return out;
  }
  return value;
}

/**
 * Stateful 2-window sustained-divergence tracker and correlated incident deduplicator.
 */
export class CorrelatedAuthorityMonitor {
  constructor(options = {}) {
    this.openThreshold = options.openThreshold ?? DEFAULT_OPEN_THRESHOLD;
    this.closeThreshold = options.closeThreshold ?? DEFAULT_CLOSE_THRESHOLD;
    this.incidents = new Map();
  }

  /**
   * Processes one complete polling window of synthetic probes.
   * Returns `{ opened, resolved, active, pending }` sanitized incident snapshots.
   */
  ingestPollWindow(probes, polledAt = new Date().toISOString()) {
    const grouped = new Map();

    for (const probe of probes) {
      const signals = evaluateSyntheticProbe(probe);
      for (const sig of signals) {
        const key = correlationKey(sig);
        let bucket = grouped.get(key);
        if (!bucket) {
          bucket = {
            key,
            chain: sig.chain,
            rootDependency: sig.rootDependency,
            epoch: sig.epoch,
            firstBadHop: String(probe.firstBadHop || probe.authorityId || sig.rootDependency),
            lastGoodHeight: typeof probe.lastGoodHeight === 'number'
              ? probe.lastGoodHeight
              : (typeof probe.authorityCheckpoint?.height === 'number' ? probe.authorityCheckpoint.height : null),
            owner: String(probe.owner || 'explorer-oncall'),
            rollbackLink: String(probe.rollbackLink || 'docs/operations/release-provenance-and-cutover.md#4-cutover--rollback-order'),
            affectedProtocols: new Set(),
            kinds: new Set(),
            details: [],
          };
          grouped.set(key, bucket);
        }
        bucket.affectedProtocols.add(sig.protocol);
        bucket.kinds.add(sig.kind);
        if (bucket.details.length < 10) {
          bucket.details.push(`${sig.protocol}: ${sig.detail}`);
        }
      }
    }

    const opened = [];
    const resolved = [];

    // Update keys observed failing in this window
    for (const [key, bucket] of grouped.entries()) {
      let state = this.incidents.get(key);
      if (!state) {
        state = {
          id: incidentIdForKey(key),
          key,
          chain: bucket.chain,
          rootDependency: bucket.rootDependency,
          epoch: bucket.epoch,
          status: 'pending',
          consecutiveBad: 0,
          consecutiveGood: 0,
          openedAt: null,
          resolvedAt: null,
          lastSeenAt: polledAt,
          affectedProtocols: [],
          kinds: [],
          sampleDetails: [],
          firstBadHop: bucket.firstBadHop,
          lastGoodHeight: bucket.lastGoodHeight,
          owner: bucket.owner,
          retryPolicy: { maxAttempts: 3, backoffSeconds: [15, 60, 180] },
          rollbackLink: bucket.rollbackLink,
          suppressUnsafeClaims: true,
        };
        this.incidents.set(key, state);
      }

      state.consecutiveBad += 1;
      state.consecutiveGood = 0;
      state.lastSeenAt = polledAt;
      state.affectedProtocols = [...new Set([...state.affectedProtocols, ...bucket.affectedProtocols])].sort();
      state.kinds = [...new Set([...state.kinds, ...bucket.kinds])].sort();
      state.sampleDetails = bucket.details;

      if (state.status !== 'open' && state.consecutiveBad >= this.openThreshold) {
        state.status = 'open';
        state.openedAt = polledAt;
        state.resolvedAt = null;
        opened.push(sanitizeAlertPayload(structuredClone(state)));
      }
    }

    // Update keys that were previously tracked but healthy in this window
    for (const [key, state] of this.incidents.entries()) {
      if (grouped.has(key)) continue;
      state.consecutiveBad = 0;
      state.consecutiveGood += 1;

      if (state.status === 'pending') {
        // Transient 1-window flicker clears silently with zero pages.
        this.incidents.delete(key);
      } else if (state.status === 'open' && state.consecutiveGood >= this.closeThreshold) {
        state.status = 'resolved';
        state.resolvedAt = polledAt;
        resolved.push(sanitizeAlertPayload(structuredClone(state)));
        this.incidents.delete(key);
      }
    }

    const active = [];
    const pending = [];
    for (const state of this.incidents.values()) {
      const clean = sanitizeAlertPayload(structuredClone(state));
      if (state.status === 'open') active.push(clean);
      else if (state.status === 'pending') pending.push(clean);
    }

    return {
      schemaVersion: 'universe-authority-monitor-v1',
      polledAt,
      opened,
      resolved,
      active,
      pending,
    };
  }
}

/**
 * Builds a non-delivering synthetic alert envelope for authorized dry-run
 * rehearsal, strictly sanitized of customer identifiers, addresses, and tokens.
 */
export function dryRunNotificationEnvelope(windowResult) {
  return sanitizeAlertPayload({
    schemaVersion: 'universe-alert-dryrun-v1',
    deliveryMode: 'dry-run-no-send',
    polledAt: windowResult.polledAt,
    pagesToOpen: windowResult.opened.length,
    pagesToResolve: windowResult.resolved.length,
    opened: windowResult.opened,
    resolved: windowResult.resolved,
  });
}
