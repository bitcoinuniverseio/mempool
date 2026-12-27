import { describe, expect, it } from 'vitest';
import { of, firstValueFrom, filter } from 'rxjs';
import { checkedUtxoEvidence } from './utxo-set/utxo-evidence';
import { UniverseHubService } from './hub/universe-hub.service';
import { readArkBatchPage } from './ark/ark-native-view';
import { checkedToken, liveEvidence } from './absp/absp';
import { checkedOfferPage } from './taproot-assets/bolt12-offer-page';
import { readGraphPackage, readGraphTransaction } from './provenance-graph/provenance-sources';
import { validHistoryCoverage, validHistorySummary } from './intelligence-platform/time-machine.component';
import { validProvider } from './private-submission/submission-validation';
import { checkedVtxo } from './ark-vpack/ark-vtxo-detail.component';
import { agesOf, kindsOf, sizesOf } from './utxo-set/supply-look';
import { checkedKnowledgeLabels, checkedKnowledgeAudit } from './intelligence-platform/knowledge-evidence';
// @ts-ignore plain JavaScript, shared with the page check
import { intelligenceFixtures } from '../../../../scripts/universe/visual-qa/intelligence-fixtures.mjs';
// @ts-ignore plain JavaScript, shared with the page check
import { marketSample, pageFixtures, pageRoutes } from '../../../../scripts/universe/visual-qa/page-fixtures.mjs';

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
    for (const path of ['utxo-set/checkpoints', 'utxo-set/distribution', 'utxo-set/protocols', 'utreexo/roots']) {
      expect(checkedUtxoEvidence('/api/v1/' + path, at('/api/v1/' + path), 'mainnet').value).toBeTruthy();
    }
    const payment = idOf('payment-map');
    expect(readGraphTransaction(at(`/api/tx/${payment}`), payment)).toBeTruthy();
    expect(readGraphPackage(at(`/api/v1/mempool/packages/${payment}`), payment)).toEqual([payment]);
  });

  it('are accepted where the page used to say "Not available"', () => {
    const get = (path: string): any => intelligenceFixtures['GET /api/v1/' + path];
    for (const part of ['overview', 'reconciliation', 'cohorts', 'economic-thresholds', 'spend-transitions']) {
      expect(checkedUtxoEvidence('/api/v1/intelligence/utxo/' + part, get('intelligence/utxo/' + part), 'mainnet').value).toBeTruthy();
    }
    const coverage = get('intelligence/history/coverage'), moment = intelligenceFixtures['POST /api/v1/intelligence/history/replays'];
    expect(validHistoryCoverage(coverage, 'mainnet')).toBe(true);
    expect(validHistorySummary(moment, 'mainnet')).toBe(true);
    expect(moment.target_block_height).toBe(coverage.latest_checkpoint_height);
    expect(get('intelligence/accelerators/providers').providers.every(validProvider)).toBe(true);
    expect(validProvider(get('intelligence/accelerators/providers/accelerator-under-test'))).toBe(true);
    expect(checkedVtxo(get('ark/vtxos/vtxo-864190-001'), 'vtxo-864190-001', 'mainnet').status).toBe('spendable');
    expect(checkedKnowledgeLabels(get('intelligence/knowledge/labels'), 'mainnet')).toBeTruthy();
    expect(checkedKnowledgeAudit(get('intelligence/knowledge/audit-log'), 'mainnet')).toBeTruthy();
  });

  it('reads coin groups in an order a person expects', () => {
    const cohorts = intelligenceFixtures['GET /api/v1/intelligence/utxo/cohorts'];
    expect(agesOf(cohorts).map(row => row.name)).toEqual(['Under a day', '1 to 7 days', '1 to 4 weeks', '1 to 3 months', '3 to 6 months', '6 to 12 months', '1 to 2 years', '2 to 5 years', '5 to 10 years', 'Over 10 years']);
    expect(sizesOf(cohorts)[0].name).toBe('Under 0.0001 BTC');
    expect(kindsOf(cohorts)[0].name).toBe('Taproot, bc1p…');
    expect(agesOf(null)).toEqual([]);
  });

  it('fill the collection and token pages, and answer an unknown market address with nothing', async () => {
    const http: any = { get: (url: string) => of(marketSample(new URL(url, 'https://x').pathname).json) }, hub = new UniverseHubService(http);
    const ranked = await firstValueFrom(hub.ranked$().pipe(filter(rows => !!rows)));
    expect(ranked).toHaveLength(30); expect(ranked!.filter(row => row.floor?.floor).length).toBe(29);
    expect((await firstValueFrom(hub.collection$('sample-1')))?.name).toBe('Sample collection 1');
    expect(await firstValueFrom(hub.items$('sample-1'))).toHaveLength(12);
    expect(await firstValueFrom(hub.runes$())).toHaveLength(12);
    expect(marketSample('/hub/unknown')).toEqual({ json: {} });
  });

  it('say they are samples', () => {
    const named = [...at('/api/v1/taproot-assets/assets').assets, ...at('/api/v1/l2/systems').systems, ...at('/api/v1/wildkin/creatures').creatures, ...at('/api/v1/network/nodes').nodes];
    for (const item of named) { expect(item.name).toMatch(/sample/i); }
  });
});
