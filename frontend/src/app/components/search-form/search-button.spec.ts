import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { withShownNames } from '@app/universe/protocol-names';
import { getRegex } from '@app/shared/regex.utils';
import { SearchFormComponent } from '@components/search-form/search-form.component';
import { SearchResultsComponent } from '@components/search-form/search-results/search-results.component';

const protocols = withShownNames([
  { id: 'runes', chain: 'bitcoin', displayName: 'Runes', aliases: [] },
  { id: 'ordinals', chain: 'bitcoin', displayName: 'Ordinals', aliases: [] },
  { id: 'cat20', chain: 'fractal', displayName: 'CAT20', aliases: ['cat-20'] },
  { id: 'dunes', chain: 'dogecoin', displayName: 'Dunes', aliases: [] },
  { id: 'zerdinals', chain: 'zcash', displayName: 'Zerdinals', aliases: [] },
] as never);

function openedBy(way: 'button' | 'enter', searchText: string) {
  const form = Object.assign(Object.create(SearchFormComponent.prototype), {
    env: { BASE_MODULE: 'mempool' }, network: '', activeChain: 'bitcoin', searchAllChains: false, universeProtocols: protocols,
    searchFeedback$: { next: vi.fn() }, navigateUniverse: vi.fn(), navigate: vi.fn(), live: {},
    regexAddress: getRegex('address', 'mainnet'), regexBlockhash: getRegex('blockhash', 'mainnet'), regexTransaction: getRegex('transaction'),
    regexBlockheight: getRegex('blockheight'), regexDate: getRegex('date'), regexUnixTimestamp: getRegex('timestamp'),
  });
  if (way === 'button') {
    form.search(searchText);
  } else {
    const list = Object.assign(Object.create(SearchResultsComponent.prototype), {
      results: { searchText, addresses: [], pools: [], nodes: [], channels: [], otherNetworks: [], universe: form.localUniverseCandidates(searchText, null) },
      selectedResult: { emit: (result: unknown) => form.selectedResult(result) },
    });
    list.ngOnChanges();
    list.handleKeyDown({ key: 'Enter', preventDefault: vi.fn() });
  }
  return { page: form.navigateUniverse.mock.calls[0]?.[0]?.join('/'), base: form.navigate.mock.calls[0]?.slice(0, 2), said: form.searchFeedback$.next.mock.calls.at(-1)?.[0] };
}

describe('the search button and the Enter key open the same page', () => {
  for (const [text, page] of Object.entries({
    'CAT20': '/protocols/cat20', 'CAT-20': '/protocols/cat20', 'cat2': '/protocols/cat20', 'runes': '/protocols/runes', 'Dunes': '/dogecoin/protocols/dunes',
    'Zordinals': '/zcash/protocols/zerdinals', 'Zerdinals': '/zcash/protocols/zerdinals',
    'SATS': '/protocols/brc20', 'ordi': '/protocols/ordinals', '2:0': '/protocols/alkanes',
    'DOG•GO•TO•THE•MOON': '/rune/DOGGOTOTHEMOON', '1:0': '/rune/1:0', '840000:3': '/rune/840000:3', 'sat:123': '/sat/123',
  })) {
    for (const way of ['button', 'enter'] as const) {
      it(`${text} by ${way}`, () => { expect(openedBy(way, text).page).toBe(page); });
    }
  }
  it('takes the start of a protocol name as a rune when it can be one', () => {
    expect(openedBy('button', 'Zordin').page).toBe('/rune/ZORDIN');
  });
  it('still sends a block height to its block', () => {
    expect(openedBy('button', '840000')).toMatchObject({ page: undefined, base: ['/block/', '840000'] });
  });
  it('says so when nothing fits', () => {
    expect(openedBy('button', 'q!')).toMatchObject({ page: undefined, base: undefined, said: expect.stringContaining('Nothing found') });
  });
});
