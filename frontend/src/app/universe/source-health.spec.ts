import { describe, expect, it } from 'vitest';
import {
  SourceEntryLike,
  countStrictlyReadySources,
  evaluateSourceHealth,
} from './source-health';
import { protocolAvailability } from './protocol-availability';
import type { ExplorerProtocolDefinition, SourceEntry } from './universe.types';

const validHash = '00000000000000000000b4e6ec24ea7f3e39b95f61640d5c1b77925be97d84a1';

describe('evaluateSourceHealth (OVH-01 & OVH-05)', () => {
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
        blockHash: '00000000000000000000b98e7fea1453e7c348323907180cfe99eb01357c0aea',
      },
    };
    const res = evaluateSourceHealth(ordStale, { chainTipHeightAtomic: '981047' });
    expect(res.strictlyReady).toBe(false);
    expect(res.state).toBe('behind');
    expect(res.tone).toBe('warn');
    expect(res.label).toBe('Behind');
    expect(res.lagBlocks).toBe(406);
  });

  it('rejects stagnant flapping recovery (OVH-05 Drops/OP_DROP 981042 lag 5 flipping degraded -> ready without advancing)', () => {
    const degradedDrops: SourceEntryLike = {
      authorityId: 'index-drops-and-opdrop',
      chain: 'bitcoin',
      network: 'mainnet',
      status: 'degraded',
      ready: false,
      checkpoint: {
        heightAtomic: '981042',
        blockHash: '00000000000000000001d5bb33291de96aae8c181b9ca3d72866d600d3693a28',
      },
    };
    const flappedDrops: SourceEntryLike = {
      ...degradedDrops,
      status: 'ready',
      ready: true,
    };
    const res = evaluateSourceHealth(flappedDrops, {
      chainTipHeightAtomic: '981047',
      maxLagBlocks: 10, // Even under a relaxed lag threshold, stagnant non-advancing recovery cannot flip green.
      previous: degradedDrops,
    });
    expect(res.strictlyReady).toBe(false);
    expect(res.state).toBe('behind');
    expect(res.tone).toBe('warn');
    expect(res.detail).toContain('without advancing');

    // Once Drops actually advances to a newer block at tip, it recovers cleanly.
    const advancedDrops: SourceEntryLike = {
      ...flappedDrops,
      checkpoint: { heightAtomic: '981047', blockHash: validHash },
    };
    const recovered = evaluateSourceHealth(advancedDrops, {
      chainTipHeightAtomic: '981047',
      previous: degradedDrops,
    });
    expect(recovered.strictlyReady).toBe(true);
    expect(recovered.state).toBe('ready');
    expect(recovered.tone).toBe('ok');
    expect(recovered.label).toBe('Working');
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
        checkpoint: { heightAtomic: '981047', blockHash: validHash },
      } as unknown as SourceEntry,
      {
        authorityId: 'ord',
        chain: 'bitcoin',
        network: 'mainnet',
        status: 'stale',
        ready: true,
        checkpoint: { heightAtomic: '980641', blockHash: validHash },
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
