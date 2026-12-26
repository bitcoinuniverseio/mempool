import { describe, expect, it } from 'vitest';
import { Subject, firstValueFrom, of } from 'rxjs';
import { ApiService } from '@app/services/api.service';
import { PriceService } from '@app/services/price.service';
import { StateService } from '@app/services/state.service';

const DAY = 86400;
const now = Math.floor(Date.now() / 1000);

function service(prices: { time: number, USD: number }[]): PriceService {
  return new PriceService(
    { getHistoricalPrice$: () => of({ prices, exchangeRates: {} }) } as unknown as ApiService,
    { env: { BASE_MODULE: 'mempool', HISTORICAL_PRICE: true, ADDITIONAL_CURRENCIES: false }, networkChanged$: new Subject() } as unknown as StateService,
  );
}

describe('block prices', () => {
  const stopped = [{ time: now - 116 * DAY, USD: 79167 }];

  for (const single of [true, false]) {
    it(`uses the stored price for a block near it (single ${single})`, async () => {
      const price = await firstValueFrom(service(stopped).getBlockPrice$(now - 115 * DAY, single, 'USD'));
      expect(price?.price.USD).toBe(79167);
    });

    it(`leaves a new block to the live price when stored prices stopped long ago (single ${single})`, async () => {
      expect(await firstValueFrom(service(stopped).getBlockPrice$(now - 600, single, 'USD'))).toBeUndefined();
    });

    it(`shows no price for an older block nothing was stored near (single ${single})`, async () => {
      const price = await firstValueFrom(service(stopped).getBlockPrice$(now - 40 * DAY, single, 'USD'));
      expect(price?.price.USD).toBe(0);
    });
  }

  it('shows no price for an old block when nothing near it is stored, and leaves a new one to the live price', async () => {
    expect((await firstValueFrom(service([]).getBlockPrice$(now - 40 * DAY, true, 'USD')))?.price.USD).toBe(0);
    expect(await firstValueFrom(service([]).getBlockPrice$(now - 600, true, 'USD'))).toBeUndefined();
  });

  it('keeps one answer per time asked for in bulk', async () => {
    const prices = await firstValueFrom(service(stopped).getPriceByBulk$([now - 117 * DAY, now - 40 * DAY, now - 600], 'USD'));
    expect(prices.map(price => price?.price.USD)).toEqual([79167, 0, undefined]);
  });
});
