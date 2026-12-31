import { describe, expect, it, vi } from 'vitest';
import { lastValueFrom, of, throwError, toArray } from 'rxjs';
import { Utxo } from '@interfaces/electrs.interface';
import { OutpointEnrichment } from '@app/universe/universe.types';
import { COIN_CHECK_LIMIT, NOTHING_KNOWN, checkCoins$, coinList, coinsWith, judgeCoin, learn } from './coin-check';

const coin = (digit: string, height: number | null = 900_000, value = 546): Utxo => ({
  txid: digit.repeat(64), vout: 0, value,
  status: height === null ? { confirmed: false } : { confirmed: true, block_height: height },
} as Utxo);
const point = (digit: string): string => `${digit.repeat(64)}:0`;

function answer(digit: string, protocols: Record<string, [state: string, height: number | null]>, held: [string, string, string?][] = []): OutpointEnrichment {
  return {
    outpoint: point(digit),
    positions: held.map(([protocolId, assetId, state = 'unspent']) => ({
      outpoint: point(digit), state, quantityAtomic: '5', asset: { protocolId, assetId, displayName: `${assetId} name`, decimals: 0 },
    })),
    freshness: {
      protocols: Object.entries(protocols).map(([protocolId, [state, height]]) => ({ protocolId, state, indexedHeightAtomic: height === null ? null : String(height) })),
    },
  } as unknown as OutpointEnrichment;
}

const FULL = { ordinals: ['answered', 950_000], runes: ['answered', 950_000] } as Record<string, [string, number]>;
const verdict = (target: Utxo, ...answers: OutpointEnrichment[]) => judgeCoin(target, learn(NOTHING_KNOWN, [target], answers)).verdict;

describe('what a coin is called', () => {
  it('is open before any answer', () => {
    expect(judgeCoin(coin('a'), NOTHING_KNOWN).verdict).toBe('open');
  });

  it('is a coin to keep as soon as one index finds something on it', () => {
    expect(verdict(coin('a'), answer('a', { ordinals: ['unavailable', null] }, [['runes', 'DOG']]))).toBe('keep');
  });

  it('has nothing on it only when every index named so far has read its block', () => {
    expect(verdict(coin('a'), answer('a', FULL))).toBe('nothing-found');
    expect(verdict(coin('a'), answer('a', { ordinals: FULL.ordinals }))).toBe('open');
    expect(verdict(coin('a'), answer('a', { ...FULL, atomicals: ['unavailable', null] }))).toBe('open');
    expect(verdict(coin('a'), answer('a', { ...FULL, atomicals: ['answered', 899_999] }))).toBe('open');
    expect(verdict(coin('a'), answer('a', { ...FULL, atomicals: ['answered', 900_000] }))).toBe('nothing-found');
    expect(verdict(coin('a'), answer('a', { ...FULL, atomicals: ['answered', null] }))).toBe('open');
  });

  it('goes back to open when another coin reveals an index that has not answered for it', () => {
    const coins = [coin('a'), coin('b')];
    const known = learn(learn(NOTHING_KNOWN, coins, [answer('a', FULL)]), coins, [answer('b', { ...FULL, atomicals: ['answered', 950_000] })]);
    expect(judgeCoin(coins[0], known).verdict).toBe('open');
    expect(judgeCoin(coins[1], known).verdict).toBe('nothing-found');
  });

  it('stays open while the coin waits for a block', () => {
    expect(verdict(coin('a', null), answer('a', FULL))).toBe('open');
  });

  it('adds up answers that each lack something', () => {
    expect(verdict(coin('a'), answer('a', { ...FULL, runes: ['stale', 1] }), answer('a', { ...FULL, ordinals: ['unavailable', null] }))).toBe('nothing-found');
  });

  it('ignores burned assets and answers about other coins', () => {
    expect(verdict(coin('a'), answer('a', FULL, [['runes', 'DOG', 'burned']]))).toBe('nothing-found');
    expect(verdict(coin('a'), answer('b', FULL, [['runes', 'DOG']]))).toBe('open');
  });
});

describe('the check', () => {
  const run = (api: { getOutpoints$: ReturnType<typeof vi.fn> }, coins: Utxo[], waits: number[]) =>
    lastValueFrom(checkCoins$(api as never, coins, NOTHING_KNOWN, waits).pipe(toArray()));

  it('asks again only about the coins that are still open', async () => {
    const api = { getOutpoints$: vi.fn()
      .mockReturnValueOnce(of({ results: [answer('a', FULL), answer('b', { ordinals: ['unavailable', null], runes: FULL.runes })] }))
      .mockReturnValueOnce(of({ results: [answer('b', FULL, [['ordinals', 'art']])] })) };
    const steps = await run(api, [coin('a'), coin('b')], [1, 1, 1]);
    expect(api.getOutpoints$.mock.calls.map(call => call[0])).toEqual([[point('a'), point('b')], [point('b')]]);
    expect(steps[0].check.running).toBe(true);
    const last = steps[steps.length - 1].check;
    expect(last.running).toBe(false);
    expect(last.coins.map(entry => entry.verdict)).toEqual(['nothing-found', 'keep']);
  });

  it('ends with open coins when the server never answers', async () => {
    const api = { getOutpoints$: vi.fn(() => throwError(() => new Error('down'))) };
    const steps = await run(api, [coin('a')], [1, 1]);
    expect(api.getOutpoints$).toHaveBeenCalledTimes(3);
    expect(steps[steps.length - 1].check).toMatchObject({ running: false, coins: [{ verdict: 'open' }] });
  });

  it('asks nothing for coins without a block, and never past the limit', async () => {
    const api = { getOutpoints$: vi.fn(() => of({ results: [] })) };
    await run(api, [coin('a', null)], [1]);
    expect(api.getOutpoints$).not.toHaveBeenCalled();
    const many = Array.from({ length: COIN_CHECK_LIMIT + 60 }, (_, vout) => ({ ...coin('a'), vout }));
    const steps = await run(api, many, []);
    expect(api.getOutpoints$.mock.calls.flatMap(call => (call as unknown[])[0] as string[])).toHaveLength(COIN_CHECK_LIMIT);
    expect(steps[steps.length - 1].check.coins).toHaveLength(COIN_CHECK_LIMIT + 60);
  });

  it('lists the coins to keep, the most valuable first', async () => {
    const api = { getOutpoints$: vi.fn(() => of({ results: [answer('a', FULL, [['ordinals', 'x']]), answer('b', FULL, [['ordinals', 'y']])] })) };
    const steps = await run(api, [coin('a', 900_000, 546), coin('b', 900_000, 10_000)], []);
    expect(coinList(coinsWith(steps[steps.length - 1].check, 'keep'))).toBe(`${point('b')}\n${point('a')}`);
  });
});
