import { HttpClient } from '@angular/common/http';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '@app/services/api.service';
import { PriceService } from '@app/services/price.service';
import { StateService } from '@app/services/state.service';
import { StorageService } from '@app/services/storage.service';

const DAYS = '/hub/market/prices/bitcoin/days';
const at = (text: string): number => Date.parse(text) / 1000;
/** The last price the stored history holds. */
const LAST = at('2026-08-28T10:00:00Z');

describe('the price of the day a payment was made', () => {
  let read: string[];
  let days: unknown;
  let network: Subject<string>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T06:00:00Z'));
    read = [];
    network = new Subject();
    days = { days: [
      { time: at('2025-02-20T00:00:00Z'), usd: 96632 },
      { time: at('2025-02-21T00:00:00Z'), usd: 98347 },
      { time: at('2026-08-28T00:00:00Z'), usd: 1 },
      { time: at('2026-10-01T00:00:00Z'), usd: 60000 },
      { time: at('2026-10-02T00:00:00Z'), usd: 61000 },
      { time: at('2026-12-30T00:00:00Z'), usd: 48000 },
      { time: at('2026-10-03T00:00:00Z'), usd: 0 },
    ] };
  });
  afterEach(() => { vi.useRealTimers(); });

  function service(stored: { time: number, USD: number }[] = [{ time: LAST, USD: 70000 }]): PriceService {
    const state = {
      env: { BASE_MODULE: 'mempool', HISTORICAL_PRICE: true, ADDITIONAL_CURRENCIES: false, ROOT_NETWORK: '' },
      isBrowser: true, network: '', networkChanged$: network, isAnyTestnet: () => false,
    } as unknown as StateService;
    const http = { get: (url: string) => {
      read.push(url);
      if (url !== DAYS) {
        const time = Number(/timestamp=(\d+)/.exec(url)?.[1]);
        const near = stored.filter(price => price.time < time && time - price.time <= 8 * 86400).sort((a, b) => b.time - a.time);
        return of({ prices: time ? near.slice(0, 1) : stored, exchangeRates: { USDEUR: 0.86 } });
      }
      return days instanceof Error ? throwError(() => days) : of(days);
    } } as unknown as HttpClient;
    return new PriceService(new ApiService(http, state, {} as StorageService), state);
  }
  const price = async (prices: PriceService, time: string, single: boolean, currency = 'USD'): Promise<Record<string, number> | undefined> =>
    (await firstValueFrom(prices.getBlockPrice$(at(time), single, currency)))?.price as unknown as Record<string, number>;

  for (const single of [true, false]) {
    it(`values a payment with the start of its own day (single ${single})`, async () => {
      expect((await price(service(), '2026-10-01T18:00:00Z', single))?.USD).toBe(60000);
      expect((await price(service(), '2026-10-02T00:30:00Z', single))?.USD).toBe(61000);
    });

    it(`keeps the stored price where there is one (single ${single})`, async () => {
      expect((await price(service(), '2026-08-28T11:00:00Z', single))?.USD).toBe(70000);
    });

    it(`takes the day itself where the stored prices are a week apart or wrong (single ${single})`, async () => {
      const weekly = [{ time: at('2025-02-20T00:00:00Z'), USD: 84090 }, { time: at('2025-02-27T00:00:00Z'), USD: 90610 }];
      expect((await price(service(weekly), '2025-02-20T00:20:00Z', single))?.USD).toBe(96632);
      expect((await price(service(weekly), '2025-02-21T15:00:00Z', single))?.USD).toBe(98347);
    });

    it(`keeps a stored price in a currency the days are not known in (single ${single})`, async () => {
      const weekly = [{ time: at('2025-02-20T00:00:00Z'), USD: 84090, EUR: 80000 }, { time: LAST, USD: 70000, EUR: 60000 }];
      expect((await price(service(weekly), '2025-02-21T15:00:00Z', single, 'EUR'))?.EUR).toBe(80000);
    });

    it(`leaves a new block to the live price (single ${single})`, async () => {
      expect(await price(service(), '2026-12-30T05:30:00Z', single)).toBeUndefined();
    });

    it(`shows nothing in a currency the days are not known in (single ${single})`, async () => {
      expect((await price(service(), '2026-10-01T18:00:00Z', single, 'EUR'))?.EUR).toBe(0);
    });

    it(`works as before when the days do not answer (single ${single})`, async () => {
      days = new Error('404');
      expect((await price(service(), '2026-10-01T18:00:00Z', single))?.USD).toBe(0);
      expect((await price(service(), '2026-08-28T11:00:00Z', single))?.USD).toBe(70000);
      days = { days: 'none' };
      expect((await price(service(), '2026-10-01T18:00:00Z', single))?.USD).toBe(0);
    });
  }

  it('answers many times at once', async () => {
    const found = await firstValueFrom(service().getPriceByBulk$([at('2026-08-28T11:00:00Z'), at('2026-10-02T09:00:00Z'), at('2026-12-30T05:30:00Z')], 'USD'));
    expect(found.map(one => one?.price.USD)).toEqual([70000, 61000, undefined]);
  });

  it('gives a payment the same value on its own page and in a list', async () => {
    for (const time of ['2026-08-28T11:00:00Z', '2026-10-01T18:00:00Z', '2026-10-02T23:59:00Z']) {
      const one = await price(service(), time, false);
      const [listed] = await firstValueFrom(service().getPriceByBulk$([at(time)], 'USD'));
      expect(listed.price.USD).toBe(one?.USD);
    }
  });

  it('does not ask for days it has no use for', async () => {
    await price(service([{ time: at('2020-01-01T00:00:00Z'), USD: 7000 }]), '2020-01-01T01:00:00Z', true);
    await price(service([{ time: at('2026-10-01T17:00:00Z'), USD: 60500 }]), '2026-10-01T17:30:00Z', true);
    expect(read).not.toContain(DAYS);
  });

  it('reads the days once for many payments', async () => {
    const prices = service();
    for (const time of ['2026-10-01T18:00:00Z', '2026-10-02T18:00:00Z']) { await price(prices, time, true); }
    expect(read.filter(url => url === DAYS)).toHaveLength(1);
  });

  it('asks for bitcoin only', async () => {
    const prices = service();
    network.next('signet');
    await price(prices, '2026-10-01T18:00:00Z', false);
    expect(read).not.toContain(DAYS);
  });
});
