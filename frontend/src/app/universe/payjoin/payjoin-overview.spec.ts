import { throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PayjoinOverviewComponent, WAYS } from './payjoin-overview.component';

const sum = (coins: { btc: string }[]) => Math.round(coins.reduce((total, coin) => total + Number(coin.btc), 0) * 100);

describe('Payjoin start page', () => {
  it('draws payments that add up, and only the normal one shows the amount paid', () => {
    for (const way of WAYS) { expect(sum(way.ins)).toBe(sum(way.outs)); }
    const [normal, payjoin] = WAYS;
    expect(normal.outs.some(coin => coin.btc === '0.01')).toBe(true);
    expect(payjoin.outs.some(coin => coin.btc === '0.01')).toBe(false);
    const gain = (way: typeof normal) => sum(way.outs.filter(coin => coin.who === 'Shop')) - sum(way.ins.filter(coin => coin.who === 'Shop'));
    expect([gain(normal), gain(payjoin)]).toEqual([1, 1]);
  });
  it('is complete when no live source answers', () => {
    const page = new PayjoinOverviewComponent({ getOverview$: () => throwError(() => ({ status: 503 })) } as any, { markForCheck: vi.fn() } as any);
    page.ngOnInit(); expect(page.overview).toBeNull(); expect(page.ways.length).toBe(2); page.ngOnDestroy();
  });
});
