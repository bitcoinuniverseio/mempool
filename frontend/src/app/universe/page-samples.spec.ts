import { describe, expect, it } from 'vitest';
import { readArkBatchPage } from './ark/ark-native-view';
import { checkedToken, liveEvidence } from './absp/absp';
import { checkedOfferPage } from './taproot-assets/bolt12-offer-page';
import { readGraphPackage, readGraphTransaction } from './provenance-graph/provenance-sources';
// @ts-ignore plain JavaScript, shared with the page check
import { pageFixtures, pageRoutes } from '../../../../scripts/universe/visual-qa/page-fixtures.mjs';

/** A sample the app itself refuses would make the page check photograph an error and call it good. */
describe('samples of the page check', () => {
  const at = (path: string): any => pageFixtures[path];
  const idOf = (route: string): string => pageRoutes.find((r: any) => r.id === route).path.split('/').pop();

  it('are accepted by the readers of the pages', () => {
    expect(checkedOfferPage(at('/api/v1/lightning/offers'), 'mainnet', 20).total).toBe(0);
    expect(readArkBatchPage(at('/api/v1/ark/batches'), 'mainnet', { after: '0', limit: 10 }).batches).toEqual([]);
    const dbtc = idOf('absp-dbtc'), token = at(`/api/v1/universe/absp/tokens/${dbtc}`);
    expect(checkedToken(token.token, dbtc).symbol).toBe('DBTC');
    expect(liveEvidence(at(`/api/v1/universe/absp/transactions/${idOf('absp-receipt')}`).evidence).state).toBe('live');
    const payment = idOf('payment-map');
    expect(readGraphTransaction(at(`/api/tx/${payment}`), payment)).toBeTruthy();
    expect(readGraphPackage(at(`/api/v1/mempool/packages/${payment}`), payment)).toEqual([payment]);
  });

  it('say they are samples', () => {
    const named = [...at('/api/v1/taproot-assets/assets').assets, ...at('/api/v1/l2/systems').systems, ...at('/api/v1/wildkin/creatures').creatures, ...at('/api/v1/network/nodes').nodes];
    for (const item of named) { expect(item.name).toMatch(/sample/i); }
  });
});
