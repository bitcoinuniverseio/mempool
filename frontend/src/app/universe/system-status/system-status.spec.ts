import { describe, expect, it } from 'vitest';
import { SystemStatusComponent } from './system-status.component';

function chain(ageMs: number, patch: Record<string, unknown> = {}): any {
  const observedAt = new Date(Date.now() - ageMs).toISOString();
  return {
    chain: 'zcash', network: 'mainnet', ready: true,
    health: {
      schemaVersion: 'universe-explorer-health-v2', chain: 'zcash', network: 'mainnet', observedAt,
      node: { reachability: 'reachable', synced: true, state: 'synced', heightAtomic: '1', blockHash: null, initialBlockDownload: false, blocksBehindNetworkAtomic: null, degradedReasons: [], observedAt, ...patch },
      confirmed: { availability: 'ready', coverage: 'complete', heightAtomic: '1', blockHash: null, lagBlocksAtomic: null, degradedReasons: [], observedAt },
      address: { availability: 'ready', coverage: 'complete', degradedReasons: [], observedAt },
      mempool: { supported: true, state: 'ready', completeness: 'complete', degradedReasons: [], observedAt },
      protocols: [],
      summary: { baseChainSynced: true, servicesReady: true, allOfferedReady: true, degradedReasons: [] },
    },
  };
}

function page(...chains: any[]): SystemStatusComponent {
  return Object.assign(Object.create(SystemStatusComponent.prototype), { chains, loading: false });
}

describe('System status', () => {
  it('says working for a fresh, healthy chain', () => {
    const view = page(chain(5_000));
    expect(view.toneWord(view.chainTone(view.chains[0]))).toBe('Working');
    expect(view.overallLabel).toBe('Everything is working');
  });

  it('says unknown, never down, for an outdated reading', () => {
    const view = page(chain(10 * 60_000));
    expect(view.toneWord(view.chainTone(view.chains[0]))).toBe('Unknown');
    expect(view.overallLabel).toBe('We could not check just now');
  });

  it('says down when the node is reported unreachable', () => {
    const view = page(chain(5_000, { reachability: 'unreachable', synced: false, state: 'unavailable' }));
    expect(view.toneWord(view.chainTone(view.chains[0]))).toBe('Down');
    expect(view.overallLabel).toBe('Having trouble right now');
  });

  it('does not call a failed check an outage', () => {
    expect(page().overallLabel).toBe('We could not check just now');
  });
});
