import { UntypedFormBuilder } from '@angular/forms';
import { EMPTY, NEVER, Subscription, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchFormComponent } from './search-form.component';

/** What the search box sends while somebody types or pastes a key into it. */
const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
const WIF = 'L1aW4aubDFB7yfras2S1mN3bqg9nwySY8nkoLmJebSLD5BWv3ENZ';

function box(chain: 'bitcoin' | 'dogecoin') {
  const sent: string[] = [];
  const note = (value: unknown) => (text: string) => { sent.push(text); return of(value); };
  const state = {
    env: { BASE_MODULE: 'mempool' }, isBrowser: false, latestBlockHeight: 981_735, networkSupportsLightning: () => true,
    searchText$: { next: () => undefined }, networkChanged$: of(''), recommendedFees$: NEVER, blocks$: NEVER, mempoolInfo$: NEVER, difficultyAdjustment$: NEVER, searchFocus$: NEVER,
  };
  const form = new SearchFormComponent(
    new UntypedFormBuilder(), { events: EMPTY, navigate: () => Promise.resolve(true) } as never, {} as never, state as never,
    { getAddressesByPrefix$: note([]) } as never, { lightningSearch$: note({ nodes: [], channels: [] }), listPools$: () => of({ body: { pools: [] } }) } as never,
    { transform: (url: string) => url } as never, {} as never, { search$: note({ groups: [], candidates: [], results: [], failures: [], privacy: { zcash: '' } }) } as never, { recentSnapshot: () => [], recentSnapshot$: () => [] } as never,
  );
  form.activeChain = chain;
  form.ngOnInit();
  let shown: { feedbackMessage?: string } = {};
  const subscription = form.typeAhead$.subscribe(value => { shown = value; });
  const type = (text: string) => { form.searchForm.get('searchText')!.setValue(text); vi.advanceTimersByTime(300); };
  return { form, sent, type, shown: () => shown, subscription };
}

describe.each(['bitcoin', 'dogecoin'] as const)('key material in the search box on %s', chain => {
  let subscription: Subscription | undefined;
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { subscription?.unsubscribe(); vi.useRealTimers(); });

  it('sends nothing past the third word of a phrase that is typed', () => {
    const search = box(chain);
    subscription = search.subscription;
    const words = PHRASE.split(' ');
    words.forEach((_, i) => search.type(words.slice(0, i + 1).join(' ')));
    expect(search.sent.length).toBeGreaterThan(0);
    expect(Math.max(...search.sent.map(text => text.split(' ').length))).toBe(3);
    expect(search.shown().feedbackMessage).toContain('was not sent');
  });

  it.each([PHRASE, WIF, 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi', 'uview1qqqq'])('sends nothing when %s is pasted and submitted', text => {
    const search = box(chain);
    subscription = search.subscription;
    search.type(text);
    search.form.search();
    vi.advanceTimersByTime(300);
    expect(search.sent).toEqual([]);
    expect(search.form.isSearching).toBe(false);
    expect(search.shown().feedbackMessage).toContain('private key or a recovery phrase');
  });

  it('still searches for everything else', () => {
    const search = box(chain);
    subscription = search.subscription;
    search.type('foundry usa');
    expect(search.sent).toContain('foundry usa');
  });
});
