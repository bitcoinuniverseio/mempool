import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { chainProtocolMatches } from '@components/search-form/chain-protocols';
import { SearchFormComponent } from '@components/search-form/search-form.component';
import { withShownNames } from '@app/universe/protocol-names';

const list = [
  { id: 'runes', chain: 'bitcoin', displayName: 'Runes', aliases: [] },
  { id: 'zerdinals', chain: 'zcash', displayName: 'Zordinals', aliases: ['universe-zerdinals'] },
  { id: 'zrunes', chain: 'zcash', displayName: 'ZRunes', aliases: [] },
] as never;

describe('protocols of the chain on screen', () => {
  it('finds Zordinals by the new name, the old name and a beginning', () => {
    for (const text of ['Zordinals', 'zord', 'Zerdinals', 'zerd']) {
      expect(chainProtocolMatches(text, 'zcash', list)).toEqual([
        { universeRoute: ['/zcash/protocols/zerdinals'], kind: 'protocol', kindLabel: 'zcash protocol', label: 'Zordinals', verified: false },
      ]);
    }
  });
  it('offers nothing from another chain', () => {
    expect(chainProtocolMatches('runes', 'zcash', list)).toEqual([]);
  });
});

describe('the search box with the answers production gives', () => {
  const proved = { chain: 'zcash', network: 'mainnet', kind: 'protocol', reference: 'zerdinals', label: 'Zerdinals', path: '/zcash/protocols/zerdinals', exact: true };
  const box = (activeChain: string, searchAllChains: boolean, response: unknown) => Object.assign(Object.create(SearchFormComponent.prototype), {
    env: { BASE_MODULE: 'mempool' }, network: '', activeChain, searchAllChains, universeProtocols: withShownNames(full), stateService: { latestBlockHeight: 929000 },
    searchFeedback$: { next: vi.fn() }, universeApiService: { search$: () => response ? of(response) : throwError(() => new Error('offline')) }, navigateUniverse: vi.fn(),
  });
  const full = [
    { id: 'runes', chain: 'bitcoin', displayName: 'Runes', aliases: [] }, { id: 'cat20', chain: 'fractal', displayName: 'CAT20', aliases: [] },
    { id: 'dunes', chain: 'dogecoin', displayName: 'Dunes', aliases: [] }, { id: 'zerdinals', chain: 'zcash', displayName: 'Zerdinals', aliases: [] },
  ];
  const answer = (rows: unknown[]) => ({ activeChain: 'zcash', groups: [{ chain: 'zcash', network: 'mainnet', results: rows }], failures: [], privacy: { zcash: '' } });

  for (const all of [true, false]) {
    for (const [text, response] of [['Zerdinals', answer([proved])], ['Zordinals', answer([])], ['Zordinals', null]] as const) {
      it(`${text}, all chains ${all}, ${response ? 'answered' : 'no answer'}: one Zordinals, on Zcash`, () => {
        const form = box('zcash', all, response);
        const rows = form.mergeCandidates(form.remoteUniverseMatches(response), form.localUniverseCandidates(text, null));
        expect(rows.filter((row: { kind: string }) => row.kind === 'protocol').map((row: { label: string }) => row.label)).toEqual(['Zordinals']);
        expect(rows[0].universeRoute).toEqual(['/zcash/protocols/zerdinals']);
        form.search(text);
        expect(form.navigateUniverse).toHaveBeenCalledWith(['/zcash/protocols/zerdinals']);
      });
    }
  }
  it('sends every protocol to a page that exists', () => {
    const form = box('bitcoin', true, null);
    const route = (id: string) => form.localUniverseCandidates(id, null).find((row: { kind: string }) => row.kind === 'protocol').universeRoute.join('/');
    expect(['runes', 'cat20', 'dunes', 'zerdinals'].map(route)).toEqual(['/protocols/runes', '/protocols/cat20', '/dogecoin/protocols/dunes', '/zcash/protocols/zerdinals']);
  });
});
