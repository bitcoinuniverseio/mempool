// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';
import { MultichainExplorerComponent } from './multichain-explorer.component';

const row = { observedAt: new Date().toISOString(), stale: false, degradedReasons: [] };
const status = (node: object, confirmed: object = {}) => ({
  chain: 'zcash', network: 'mainnet',
  health: {
    schemaVersion: 'universe-explorer-health-v2', chain: 'zcash', network: 'mainnet',
    node: { ...row, reachability: 'reachable', state: 'synced', synced: true, initialBlockDownload: false,
      heightAtomic: '3708816', blockHash: null, blocksBehindNetworkAtomic: null, ...node },
    confirmed: { ...row, heightAtomic: '3708816', blockHash: null, lagBlocksAtomic: null, availability: 'ready', coverage: 'complete', ...confirmed },
    address: { ...row, availability: 'ready', coverage: 'complete' },
    mempool: { ...row, supported: true, state: 'ready', completeness: 'complete' },
    protocols: [], summary: { degradedReasons: [], allOfferedReady: true, servicesReady: true, baseChainSynced: true },
  },
});
const say = async (code: number, page: string, answer: unknown = of(status({}))) => {
  const getChainStatus$ = vi.fn(() => answer);
  const component = new MultichainExplorerComponent({} as never, { url: '/zcash/block/x' } as never,
    { getChainStatus$ } as never, {} as never, {} as never, {} as never, {} as never);
  const text = await firstValueFrom(component['failure$']({ status: code }, page as never));
  return { text, asked: getChainStatus$.mock.calls.length };
};

describe('what a chain page says when something is missing', () => {
  it('names the block our copy stops at when the node is away or behind', async () => {
    const expected = `Our Zcash data stops at block ${(3708816).toLocaleString()}. This may be newer.`;
    expect((await say(404, 'block', of(status({ reachability: 'unreachable', state: 'unknown', synced: null })))).text).toBe(expected);
    expect((await say(404, 'transaction', of(status({ synced: false, state: 'behind' })))).text).toBe(expected);
    expect((await say(404, 'block', of(status({ observedAt: '2026-01-01T00:00:00Z' })))).text).toBe(expected);
  });

  it('follows the index when it lags behind a healthy node', async () => {
    const lagging = status({ heightAtomic: '3711752' }, { heightAtomic: '3711741', lagBlocksAtomic: '11', availability: 'degraded' });
    expect((await say(404, 'block', of(lagging))).text).toBe(`Our Zcash data stops at block ${(3711741).toLocaleString()}. This may be newer.`);
    const caughtUp = status({ heightAtomic: '3711752' }, { heightAtomic: '3711752', lagBlocksAtomic: '0' });
    expect((await say(404, 'block', of(caughtUp))).text).toBe('We could not find this on Zcash.');
  });

  it('says it was not found when our copy is up to date or cannot be asked', async () => {
    expect((await say(404, 'block')).text).toBe('We could not find this on Zcash.');
    expect((await say(404, 'block', throwError(() => new Error('down')))).text).toBe('We could not find this on Zcash.');
    expect((await say(404, 'block', of(status({ reachability: 'unreachable', heightAtomic: null }, { heightAtomic: null })))).text).toBe('We could not find this on Zcash.');
  });

  it('does not blame an address when a token will not open, and asks for nothing extra', async () => {
    expect(await say(400, 'protocol-detail')).toEqual({ text: 'We could not open this on Zcash.', asked: 0 });
    expect((await say(400, 'address')).text).toContain('does not look like a Zcash address');
  });
});
