import {isolatedBackend, defaultMock, quietLogger} from '../../test-support/isolated-backend-helper';

const DAY = 86400;
const LAST = 1787911200; // 2026-08-28, where the stored prices stop

describe('a stored price answers only for the days around it', () => {
  const setup = (stored: Record<string, number>[]): any => isolatedBackend('repositories/PricesRepository.ts', {
    '../logger': quietLogger,
    '../config': defaultMock({ FIAT_PRICE: { ENABLED: false, API_KEY: '' } }),
    '../tasks/price-updater': defaultMock({ getEmptyPricesObj: () => ({ USD: -1, EUR: -1 }) }),
    '../database': defaultMock({
      query: async (sql: string, params?: number[]) => {
        const sorted = [...stored].sort((a, b) => b.time - a.time);
        return [(params ? sorted.filter(row => row.time < params[0]) : sorted).slice(0, 1)];
      },
    }),
  }).default;
  const stored = [{ time: LAST, USD: 79167, EUR: 68000 }, { time: LAST - 60 * DAY, USD: 62890, EUR: 54000 }];

  for (const currency of ['USD', 'EUR', undefined]) {
    it(`gives the price near the date (${currency ?? 'all currencies'})`, async () => {
      const answer = await setup(stored).$getNearestHistoricalPrice(LAST + 7 * DAY, currency);
      expect(answer.prices.map((price: any) => [price.time, price.USD])).toEqual([[LAST, 79167]]);
    });

    it(`gives none long after the last one (${currency ?? 'all currencies'})`, async () => {
      expect((await setup(stored).$getNearestHistoricalPrice(LAST + 120 * DAY, currency)).prices).toEqual([]);
      expect((await setup(stored).$getNearestHistoricalPrice(LAST - 30 * DAY, currency)).prices).toEqual([]);
    });

    it(`gives none before the first one, not a zero (${currency ?? 'all currencies'})`, async () => {
      expect((await setup(stored).$getNearestHistoricalPrice(1231006505, currency)).prices).toEqual([]);
    });
  }
});
