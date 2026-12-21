import { describe, expect, it } from 'vitest';
import {
  SourceEntryLike,
  SourceHealthTracker,
  countStrictlyReadySources,
  evaluateSourceHealth,
} from './source-health';
import { protocolAvailability } from './protocol-availability';
import type { ExplorerProtocolDefinition, SourceEntry } from './universe.types';

const HASH_A = '00000000000000000000b4e6ec24ea7f3e39b95f61640d5c1b77925be97d84a1';
const HASH_B = '00000000000000000001d5bb33291de96aae8c181b9ca3d72866d600d3693a28';
const BASE_NOW_MS = Date.parse('2026-12-21T14:20:00.000Z');

describe('evaluateSourceHealth & SourceHealthTracker (Section 19 / OVH-01 & OVH-05)', () => {
  it('never labels stale + ready:true (e.g. Ord 406 blocks behind) as Working', () => {
    const ordStale: SourceEntryLike = {
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      protocols: ['ordinals', 'rare_sats', 'runes'],
      status: 'stale',
      ready: true,
      checkpoint: {
        heightAtomic: '980641',
        blockHash: HASH_A,
      },
    };
    const res = evaluateSourceHealth(ordStale, { chainTipHeightAtomic: '981047' });
    expect(res.strictlyReady).toBe(false);
    expect(res.state).toBe('behind');
    expect(res.tone).toBe('warn');
    expect(res.label).toBe('Behind');
    expect(res.lagBlocks).toBe(406);
  });

  it('holds an impaired checkpoint across repeated unchanged ready polls (height 100, tip 101, lag 1) until verified advancement', () => {
    const degraded: SourceEntryLike = {
      authorityId: 'index-drops-and-opdrop',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'degraded',
      ready: false,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A },
    };
    const unchangedReady: SourceEntryLike = {
      ...degraded,
      status: 'ready',
      ready: true,
      lagBlocks: 1,
    };

    // Pure chaining via evaluateSourceHealth
    const poll0 = evaluateSourceHealth(degraded, { chainTipHeightAtomic: '101' });
    expect(poll0.state).toBe('degraded');
    expect(poll0.impairedCheckpoint?.heightAtomic).toBe('100');

    const poll1 = evaluateSourceHealth(unchangedReady, { chainTipHeightAtomic: '101', previous: poll0 });
    expect(poll1.strictlyReady).toBe(false);
    expect(poll1.state).toBe('behind');
    expect(poll1.label).toBe('Behind');
    expect(poll1.impairedCheckpoint?.heightAtomic).toBe('100');

    // Second and third unchanged ready polls MUST STAY Behind (Section 19 Fresh Failure #1).
    const poll2 = evaluateSourceHealth(unchangedReady, { chainTipHeightAtomic: '101', previous: poll1 });
    expect(poll2.strictlyReady).toBe(false);
    expect(poll2.state).toBe('behind');
    expect(poll2.label).toBe('Behind');
    expect(poll2.impairedCheckpoint?.heightAtomic).toBe('100');

    const poll3 = evaluateSourceHealth(unchangedReady, { chainTipHeightAtomic: '101', previous: poll2 });
    expect(poll3.strictlyReady).toBe(false);
    expect(poll3.state).toBe('behind');

    // Verified advancement to height 101 clears the held impairment cleanly.
    const advanced: SourceEntryLike = {
      ...unchangedReady,
      lagBlocks: 0,
      checkpoint: { heightAtomic: '101', blockHash: HASH_B },
    };
    const poll4 = evaluateSourceHealth(advanced, { chainTipHeightAtomic: '101', previous: poll3 });
    expect(poll4.strictlyReady).toBe(true);
    expect(poll4.state).toBe('ready');
    expect(poll4.label).toBe('Working');
    expect(poll4.impairedCheckpoint).toBeNull();
  });

  it('derives lag from trusted same-network tip and rejects contradictory lagBlocks=0 at height 100 / tip 505', () => {
    const lyingZeroLag: SourceEntryLike = {
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      lagBlocks: 0,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A },
    };
    const res = evaluateSourceHealth(lyingZeroLag, { chainTipHeightAtomic: '505' });
    expect(res.strictlyReady).toBe(false);
    expect(res.state).toBe('behind');
    expect(res.label).toBe('Behind');
    expect(res.lagBlocks).toBe(405);
    expect(res.detail).toContain('Contradictory lag');
    expect(res.detail).toContain('0');
    expect(res.detail).toContain('405');

    // Even a small contradictory lag (reported 0 while trusted tip is 1 ahead) fails closed.
    const subtleContradiction = evaluateSourceHealth(lyingZeroLag, { chainTipHeightAtomic: '101' });
    expect(subtleContradiction.strictlyReady).toBe(false);
    expect(subtleContradiction.state).toBe('degraded');
    expect(subtleContradiction.lagBlocks).toBe(1);

    // Self-contradictory lagBlocks vs blocksBehind fails closed.
    const selfContradiction = evaluateSourceHealth({
      ...lyingZeroLag,
      blocksBehind: 0,
      lagBlocks: 2,
    });
    expect(selfContradiction.strictlyReady).toBe(false);
    expect(selfContradiction.state).toBe('degraded');
  });

  it('rejects future heights, conflicting tip hashes, missing/invalid checkpoints, and future/expired clocks', () => {
    const base: SourceEntryLike = {
      authorityId: 'index-mezcal',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: {
        heightAtomic: '505',
        blockHash: HASH_A,
        observedAt: new Date(BASE_NOW_MS - 60_000).toISOString(),
      },
    };

    // Valid baseline passes.
    expect(evaluateSourceHealth(base, {
      chainTipHeightAtomic: '505',
      chainTipBlockHash: HASH_A,
      nowMs: BASE_NOW_MS,
    }).strictlyReady).toBe(true);

    // Future height (506 > tip 505) rejected.
    const futureHeight = evaluateSourceHealth(
      { ...base, checkpoint: { ...base.checkpoint, heightAtomic: '506' } },
      { chainTipHeightAtomic: '505', nowMs: BASE_NOW_MS },
    );
    expect(futureHeight.strictlyReady).toBe(false);
    expect(futureHeight.state).toBe('degraded');
    expect(futureHeight.detail).toContain('exceeds trusted chain tip');

    // Conflicting tip hash at same height rejected with reorgDetected=true.
    const wrongTipHash = evaluateSourceHealth(base, {
      chainTipHeightAtomic: '505',
      chainTipBlockHash: HASH_B,
      nowMs: BASE_NOW_MS,
    });
    expect(wrongTipHash.strictlyReady).toBe(false);
    expect(wrongTipHash.state).toBe('degraded');
    expect(wrongTipHash.reorgDetected).toBe(true);

    // Missing blockHash rejected.
    const missingHash = evaluateSourceHealth(
      { ...base, checkpoint: { heightAtomic: '505' } },
      { chainTipHeightAtomic: '505', nowMs: BASE_NOW_MS },
    );
    expect(missingHash.strictlyReady).toBe(false);
    expect(missingHash.state).toBe('degraded');

    // Future clock (> 5 min ahead) rejected.
    const futureClock = evaluateSourceHealth(
      {
        ...base,
        checkpoint: {
          ...base.checkpoint,
          observedAt: new Date(BASE_NOW_MS + 10 * 60_000).toISOString(),
        },
      },
      { chainTipHeightAtomic: '505', nowMs: BASE_NOW_MS },
    );
    expect(futureClock.strictlyReady).toBe(false);
    expect(futureClock.state).toBe('degraded');
    expect(futureClock.detail).toContain('future');

    // Expired clock (> 30 min old) rejected as Behind.
    const expiredClock = evaluateSourceHealth(
      {
        ...base,
        checkpoint: {
          ...base.checkpoint,
          observedAt: new Date(BASE_NOW_MS - 45 * 60_000).toISOString(),
        },
      },
      { chainTipHeightAtomic: '505', nowMs: BASE_NOW_MS },
    );
    expect(expiredClock.strictlyReady).toBe(false);
    expect(expiredClock.state).toBe('behind');
    expect(expiredClock.detail).toContain('freshness threshold');

    // Malformed timestamp rejected.
    const badClock = evaluateSourceHealth(
      { ...base, checkpoint: { ...base.checkpoint, observedAt: 'not-a-timestamp' } },
      { chainTipHeightAtomic: '505', nowMs: BASE_NOW_MS },
    );
    expect(badClock.strictlyReady).toBe(false);
    expect(badClock.state).toBe('degraded');
  });

  it('handles reorg recovery via proven corrected branch at trusted tip and rejects height regression', () => {
    const tracker = new SourceHealthTracker(() => BASE_NOW_MS);
    tracker.setTrustedTip({
      chain: 'bitcoin',
      network: 'mainnet',
      heightAtomic: '100',
      blockHash: HASH_A,
    });

    // Degraded on orphaned branch HASH_A at height 100.
    const d0 = tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'degraded',
      ready: false,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A },
    });
    expect(d0.state).toBe('degraded');

    // Trusted tip reorgs at height 100 to HASH_B.
    tracker.setTrustedTip({
      chain: 'bitcoin',
      network: 'mainnet',
      heightAtomic: '100',
      blockHash: HASH_B,
    });

    // Source still reports HASH_A as ready -> rejected as conflicting with tip!
    const d1 = tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A },
    });
    expect(d1.strictlyReady).toBe(false);
    expect(d1.reorgDetected).toBe(true);

    // Source switches to proven corrected branch HASH_B at trusted tip -> recovers!
    const d2 = tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: { heightAtomic: '100', blockHash: HASH_B },
    });
    expect(d2.strictlyReady).toBe(true);
    expect(d2.state).toBe('ready');
    expect(d2.reorgDetected).toBe(true);
    expect(d2.impairedCheckpoint).toBeNull();

    // Advance to 101 then regress back to 100 -> rejected as Behind with reorgDetected=true.
    tracker.setTrustedTip({ chain: 'bitcoin', network: 'mainnet', heightAtomic: '101', blockHash: HASH_A });
    expect(tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: { heightAtomic: '101', blockHash: HASH_A },
    }).strictlyReady).toBe(true);

    const regressed = tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: { heightAtomic: '100', blockHash: HASH_B },
    });
    expect(regressed.strictlyReady).toBe(false);
    expect(regressed.state).toBe('behind');
    expect(regressed.reorgDetected).toBe(true);
  });

  it('shares one clock, trusted tips, and impaired checkpoints across status, protocol detail, reload, and chain switches', () => {
    let fakeNow = BASE_NOW_MS;
    const tracker = new SourceHealthTracker(() => fakeNow);
    tracker.setTrustedTip({ chain: 'bitcoin', network: 'mainnet', heightAtomic: '101' });
    tracker.setTrustedTip({ chain: 'dogecoin', network: 'mainnet', heightAtomic: '6507825' });

    const ordProto = {
      id: 'ordinals',
      chain: 'bitcoin',
      releaseStatus: 'verified read only',
      indexerAuthority: 'ord',
      implementedReadOperations: ['registry', 'inscription'],
    } as unknown as ExplorerProtocolDefinition;

    // Poll 0 on /system-status observes ord degraded at height 100 (tip 101).
    tracker.observe({
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'degraded',
      ready: false,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A },
    });

    // Poll 1 & Poll 2 report stagnant ready at height 100.
    const stagnantEntry = {
      authorityId: 'ord',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      lagBlocks: 1,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A, observedAt: new Date(fakeNow).toISOString() },
    } as unknown as SourceEntry;

    expect(tracker.observe(stagnantEntry).state).toBe('behind');
    expect(tracker.observe(stagnantEntry).state).toBe('behind');

    // /protocols and /protocols/:id sharing the same tracker agree: 'catching-up' (not 'available'!).
    const byAuth = new Map<string, SourceEntry>([['ord', stagnantEntry]]);
    expect(protocolAvailability(ordProto, byAuth, { tracker, expectedNetwork: 'mainnet' })).toBe('catching-up');

    // Dogecoin scope is completely independent of Bitcoin impairment.
    const dogeEval = tracker.observe({
      authorityId: 'ord',
      chain: 'dogecoin',
      network: 'mainnet',
      status: 'ready',
      ready: true,
      checkpoint: { heightAtomic: '6507825', blockHash: HASH_B, observedAt: new Date(fakeNow).toISOString() },
    });
    expect(dogeEval.strictlyReady).toBe(true);

    // Full reload or network switch resets Bitcoin scope cleanly without leaking prior impairment.
    tracker.resetScope('bitcoin', 'mainnet');
    expect(tracker.getLedgerEntry('ord', 'bitcoin', 'mainnet')).toBeNull();
    expect(tracker.getLedgerEntry('ord', 'dogecoin', 'mainnet')?.strictlyReady).toBe(true);

    // After reload with fresh tip 100 and fresh clock, height 100 with matching lag 0 is healthy.
    tracker.setTrustedTip({ chain: 'bitcoin', network: 'mainnet', heightAtomic: '100' });
    const freshEntry = {
      ...stagnantEntry,
      lagBlocks: 0,
      checkpoint: { heightAtomic: '100', blockHash: HASH_A, observedAt: new Date(fakeNow).toISOString() },
    } as unknown as SourceEntry;
    expect(tracker.observe(freshEntry).strictlyReady).toBe(true);
    const byAuthFresh = new Map<string, SourceEntry>([['ord', freshEntry]]);
    expect(protocolAvailability(ordProto, byAuthFresh, { tracker, expectedNetwork: 'mainnet' })).toBe('available');

    // Advancing the shared clock by 45 minutes expires the same observation everywhere.
    fakeNow += 45 * 60_000;
    expect(protocolAvailability(ordProto, byAuthFresh, { tracker, expectedNetwork: 'mainnet' })).toBe('catching-up');
  });

  it('distinguishes behind, catching-up, degraded, failed read, not configured, unsupported, and unknown', () => {
    expect(evaluateSourceHealth({ status: 'syncing', ready: false }).label).toBe('Catching up');
    expect(evaluateSourceHealth({ status: 'degraded', ready: false }).label).toBe('Degraded');
    expect(evaluateSourceHealth({ status: 'unreachable', ready: false }).label).toBe('Failed read');
    expect(evaluateSourceHealth({ status: 'unconfigured', ready: false }).label).toBe('Not configured');
    expect(evaluateSourceHealth({ status: 'unsupported', ready: false }).label).toBe('Unsupported');
    expect(evaluateSourceHealth(null).label).toBe('Unknown');
    expect(evaluateSourceHealth({ status: 'ready', ready: true, checkpoint: null }).strictlyReady).toBe(false);
    expect(evaluateSourceHealth({ status: 'ready', ready: true, checkpoint: { heightAtomic: '981047', blockHash: 'not-a-hash' } }).strictlyReady).toBe(false);
  });

  it('keeps /protocols availability and /system-status strict counts identical across Fractal CAT20 and Bitcoin sources', () => {
    const sources: SourceEntry[] = [
      {
        authorityId: 'index-mezcal',
        chain: 'bitcoin',
        network: 'mainnet',
        status: 'ready',
        ready: true,
        checkpoint: { heightAtomic: '981047', blockHash: HASH_A },
      } as unknown as SourceEntry,
      {
        authorityId: 'ord',
        chain: 'bitcoin',
        network: 'mainnet',
        status: 'stale',
        ready: true,
        checkpoint: { heightAtomic: '980641', blockHash: HASH_A },
      } as unknown as SourceEntry,
      {
        authorityId: 'index-cat20',
        chain: 'fractal',
        network: 'mainnet',
        status: 'unconfigured',
        ready: false,
        checkpoint: null,
      } as unknown as SourceEntry,
    ];

    expect(countStrictlyReadySources(sources, () => ({ chainTipHeightAtomic: '981047' }))).toBe(1);

    const byAuth = new Map(sources.map((s) => [s.authorityId, s]));
    const ordProto = {
      id: 'ordinals',
      chain: 'bitcoin',
      releaseStatus: 'verified read only',
      indexerAuthority: 'ord',
      implementedReadOperations: ['registry', 'inscription'],
    } as unknown as ExplorerProtocolDefinition;
    const cat20Proto = {
      id: 'cat20',
      chain: 'fractal',
      releaseStatus: 'verified read only',
      indexerAuthority: 'index-cat20',
      implementedReadOperations: ['registry', 'activity'],
    } as unknown as ExplorerProtocolDefinition;
    const wrongChainProto = {
      id: 'cat20',
      chain: 'fractal',
      releaseStatus: 'verified read only',
      indexerAuthority: 'index-mezcal',
      implementedReadOperations: ['registry', 'activity'],
    } as unknown as ExplorerProtocolDefinition;

    expect(protocolAvailability(ordProto, byAuth)).toBe('catching-up');
    expect(protocolAvailability(cat20Proto, byAuth)).toBe('unconfigured');
    expect(protocolAvailability(wrongChainProto, byAuth)).toBe('degraded');
  });
});
