import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CorrelatedAuthorityMonitor,
  dryRunNotificationEnvelope,
  evaluateSyntheticProbe,
  sanitizeAlertPayload,
} from './authority-monitor.mjs';

test('deduplicates 20 correlated protocol failures sharing (chain, rootDependency, epoch) into 1 incident after 2 windows', () => {
  const monitor = new CorrelatedAuthorityMonitor({ openThreshold: 2, closeThreshold: 2 });
  const makeCorrelatedBatch = () =>
    Array.from({ length: 20 }, (_, i) => ({
      chain: 'bitcoin',
      protocol: `proto_${i + 1}`,
      rootDependency: 'ord-full-dest-b',
      epoch: '980812',
      nodeHealthy: true,
      feedHttpStatus: 502,
      nodeTipHeight: 980812,
      authorityCheckpoint: { height: 980441, hash: '0'.repeat(64) },
      maxLagBlocks: 6,
    }));

  // Poll 1: transient window -> pending only, zero opened incidents
  const w1 = monitor.ingestPollWindow(makeCorrelatedBatch(), '2026-12-19T16:00:00Z');
  assert.equal(w1.opened.length, 0);
  assert.equal(w1.active.length, 0);
  assert.equal(w1.pending.length, 1);
  assert.equal(w1.pending[0].affectedProtocols.length, 20);

  // Poll 2: sustained divergence -> opens exactly 1 deduplicated incident
  const w2 = monitor.ingestPollWindow(makeCorrelatedBatch(), '2026-12-19T16:01:00Z');
  assert.equal(w2.opened.length, 1);
  assert.equal(w2.active.length, 1);
  assert.equal(w2.opened[0].affectedProtocols.length, 20);
  assert.equal(w2.opened[0].rootDependency, 'ord-full-dest-b');
});

test('keeps independent root dependencies as distinct incidents and closes only after 2 consecutive healthy windows', () => {
  const monitor = new CorrelatedAuthorityMonitor({ openThreshold: 2, closeThreshold: 2 });
  const twoRoots = [
    {
      chain: 'bitcoin',
      protocol: 'atomicals_nft',
      rootDependency: 'atomicals-electrumx-8081',
      epoch: '969052',
      nodeHealthy: true,
      feedHttpStatus: 502,
      authorityCheckpoint: {
        height: 969052,
        hash: 'a45140afb7f4c1f0fd02df7440a9b52cd9ffb4a5345f6c6ecf8abac240a846a7',
      },
    },
    {
      chain: 'dogecoin',
      protocol: 'tap_doge',
      rootDependency: 'tap-doge-replay',
      epoch: '5626925',
      nodeHealthy: true,
      feedConfigured: false,
    },
  ];

  monitor.ingestPollWindow(twoRoots, '2026-12-19T16:00:00Z');
  const w2 = monitor.ingestPollWindow(twoRoots, '2026-12-19T16:01:00Z');
  assert.equal(w2.opened.length, 2);
  assert.equal(w2.active.length, 2);

  // One healthy poll must NOT close the incidents yet
  const w3 = monitor.ingestPollWindow([], '2026-12-19T16:02:00Z');
  assert.equal(w3.resolved.length, 0);
  assert.equal(w3.active.length, 2);

  // Second consecutive healthy poll closes both cleanly
  const w4 = monitor.ingestPollWindow([], '2026-12-19T16:03:00Z');
  assert.equal(w4.resolved.length, 2);
  assert.equal(w4.active.length, 0);
});

test('transient 1-window flicker clears without paging', () => {
  const monitor = new CorrelatedAuthorityMonitor({ openThreshold: 2, closeThreshold: 2 });
  const w1 = monitor.ingestPollWindow(
    [
      {
        chain: 'bitcoin',
        protocol: 'stamps',
        rootDependency: 'index-stamps',
        epoch: '980812',
        nodeHealthy: true,
        feedHttpStatus: 502,
      },
    ],
    '2026-12-19T16:00:00Z',
  );
  assert.equal(w1.opened.length, 0);
  assert.equal(w1.pending.length, 1);

  const w2 = monitor.ingestPollWindow([], '2026-12-19T16:01:00Z');
  assert.equal(w2.opened.length, 0);
  assert.equal(w2.active.length, 0);
  assert.equal(w2.pending.length, 0);
});

test('detects cache drift, false-empty positive control, and strips sensitive data', () => {
  const signals = evaluateSyntheticProbe({
    chain: 'bitcoin',
    protocol: 'runes',
    rootDependency: 'ord-runes',
    epoch: '980812',
    nodeHealthy: true,
    nodeTipHeight: 980812,
    authorityCheckpoint: { height: 980812, hash: '0'.repeat(64) },
    publicCachedCheckpoint: { height: 980805, hash: '0'.repeat(64) },
    maxCacheDriftBlocks: 2,
    positiveControl: { expectedNonEmpty: true, observedCount: 0, markedIncomplete: false },
  });
  const kinds = signals.map((s) => s.kind);
  assert.ok(kinds.includes('cache-drift'));
  assert.ok(kinds.includes('false-empty-control'));

  const sanitized = sanitizeAlertPayload({
    detail: 'Saw address bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh in message',
    bearerToken: 'secret-should-drop',
    customerEmail: 'nope@example.com',
    safeCount: 3,
  });
  assert.equal(sanitized.bearerToken, undefined);
  assert.equal(sanitized.customerEmail, undefined);
  assert.equal(sanitized.safeCount, 3);
  assert.ok(!sanitized.detail.includes('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'));
  assert.ok(sanitized.detail.includes('[REDACTED_ADDR]'));
});

test('detects wrong-provider HTTP 200 (TAP->ChainBloom, Stamps->DMT), Doge-TAP DNS/TLS, B2 integrity, and stale data', () => {
  const tapWrong = evaluateSyntheticProbe({
    chain: 'bitcoin',
    protocol: 'tap',
    rootDependency: 'index-tap',
    epoch: '980835',
    nodeHealthy: true,
    feedHttpStatus: 200,
    serviceIdentity: {
      expectedService: 'index-tap',
      observedService: 'index-chainbloom',
      expectedProtocol: 'tap',
      observedProtocol: 'chainbloom',
    },
  });
  assert.ok(tapWrong.some((s) => s.kind === 'wrong-provider-http-200'));

  const stampsWrong = evaluateSyntheticProbe({
    chain: 'bitcoin',
    protocol: 'stamps',
    rootDependency: 'index-stamps',
    epoch: '980835',
    nodeHealthy: true,
    feedHttpStatus: 200,
    serviceIdentity: {
      expectedService: 'index-stamps',
      observedService: 'index-dmt',
      expectedProtocol: 'stamps',
      observedProtocol: 'dmt',
    },
  });
  assert.ok(stampsWrong.some((s) => s.kind === 'wrong-provider-http-200'));

  const dogeDnsTls = evaluateSyntheticProbe({
    chain: 'dogecoin',
    protocol: 'tap_doge',
    rootDependency: 'index-doge-tap',
    epoch: '6505325',
    transportErrorCode: 'CERT_HAS_EXPIRED',
  });
  assert.ok(dogeDnsTls.some((s) => s.kind === 'transport-dns-tls'));

  const b2AndStale = evaluateSyntheticProbe({
    chain: 'bitcoin',
    protocol: 'dust20',
    rootDependency: 'universe-media',
    epoch: '980835',
    mediaIntegrity: { storageAvailable: false, digestMatched: false },
    observedAgeSeconds: 1800,
    maxAgeSeconds: 300,
  });
  const kinds = b2AndStale.map((s) => s.kind);
  assert.ok(kinds.includes('media-integrity'));
  assert.ok(kinds.includes('stale-data'));

  const wsBroken = evaluateSyntheticProbe({
    chain: 'bitcoin',
    protocol: 'pulse',
    rootDependency: 'explorer-gateway-ws',
    epoch: '980925',
    wsStatus: { upgradeHttpStatus: 502, heartbeatTimedOut: false },
  });
  assert.ok(wsBroken.some((s) => s.kind === 'ws-broken'));
});

test('20 correlated failures collapse into 1 incident, close after 2 good windows, and reopen on fresh recurrence', () => {
  const monitor = new CorrelatedAuthorityMonitor({ openThreshold: 2, closeThreshold: 2 });
  const twentyProbes = Array.from({ length: 20 }, (_, i) => ({
    chain: 'bitcoin',
    protocol: `proto_${i}`,
    rootDependency: 'shared-core-rpc-relay',
    firstBadHop: 'dest-a-rpc-relay',
    lastGoodHeight: 980900,
    owner: 'indexer-oncall',
    epoch: '980925',
    nodeHealthy: true,
    feedHttpStatus: 503,
  }));

  // Window 1: pending only (no page yet)
  const w1 = monitor.ingestPollWindow(twentyProbes, '2026-12-20T12:00:00Z');
  assert.equal(w1.opened.length, 0);
  assert.equal(w1.pending.length, 1);

  // Window 2: opens exactly 1 incident covering all 20 children
  const w2 = monitor.ingestPollWindow(twentyProbes, '2026-12-20T12:01:00Z');
  assert.equal(w2.opened.length, 1);
  assert.equal(w2.opened[0].affectedProtocols.length, 20);
  assert.equal(w2.opened[0].firstBadHop, 'dest-a-rpc-relay');
  assert.equal(w2.opened[0].lastGoodHeight, 980900);
  assert.equal(w2.opened[0].suppressUnsafeClaims, true);

  const envelope = dryRunNotificationEnvelope(w2);
  assert.equal(envelope.deliveryMode, 'dry-run-no-send');
  assert.equal(envelope.pagesToOpen, 1);

  // Window 3 & 4: healthy -> closes on second good window
  const w3 = monitor.ingestPollWindow([], '2026-12-20T12:02:00Z');
  assert.equal(w3.resolved.length, 0);
  assert.equal(w3.active.length, 1);
  const w4 = monitor.ingestPollWindow([], '2026-12-20T12:03:00Z');
  assert.equal(w4.resolved.length, 1);
  assert.equal(w4.active.length, 0);

  // Window 5 & 6: fresh recurrence reopens cleanly on second bad window
  const w5 = monitor.ingestPollWindow(twentyProbes.slice(0, 3), '2026-12-20T12:04:00Z');
  assert.equal(w5.opened.length, 0);
  const w6 = monitor.ingestPollWindow(twentyProbes.slice(0, 3), '2026-12-20T12:05:00Z');
  assert.equal(w6.opened.length, 1);
});

test('flags contradictory ready=true alongside status=stale (Ord 980541 lagging 397 blocks behind 980938)', () => {
  const ordStaleProbe = {
    chain: 'bitcoin',
    protocol: 'ordinals',
    rootDependency: 'ord',
    epoch: '980938',
    nodeHealthy: true,
    nodeTipHeight: 980938,
    authorityCheckpoint: { height: 980541, hash: '0'.repeat(64) },
    maxLagBlocks: 6,
    reportedReady: true,
    reportedStatus: 'stale',
  };
  const signals = evaluateSyntheticProbe(ordStaleProbe);
  const kinds = signals.map((s) => s.kind);
  assert.ok(kinds.includes('contradictory-readiness'));
  assert.ok(kinds.includes('checkpoint-divergence'));

  const monitor = new CorrelatedAuthorityMonitor({ openThreshold: 2, closeThreshold: 2 });
  const w1 = monitor.ingestPollWindow([ordStaleProbe], '2026-12-20T14:30:00Z');
  assert.equal(w1.opened.length, 0);
  const w2 = monitor.ingestPollWindow([ordStaleProbe], '2026-12-20T14:31:00Z');
  assert.equal(w2.opened.length, 1);
  assert.ok(w2.opened[0].kinds.includes('contradictory-readiness'));
});
