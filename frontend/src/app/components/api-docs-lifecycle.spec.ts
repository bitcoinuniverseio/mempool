// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { Scroll } from '@angular/router';
import { ApiDocsComponent } from '@app/docs/api-docs/api-docs.component';
vi.mock('@app/docs/api-docs/api-docs-data', () => ({faqData: [], restApiDocsData: [], wsApiDocsData: [], electrumApiDocsData: []}));

function setup() {
  const network = new BehaviorSubject('signet');
  const c = new ApiDocsComponent({
    network: 'signet', networkChanged$: network, backend$: of('esplora'),
    env: {BASE_MODULE: 'mempool', ROOT_NETWORK: ''}, timeLtr: new BehaviorSubject(false),
  } as any, {snapshot: {fragment: null}} as any, {events: of()} as any);
  c.ngOnInit();
  return {c, network};
}
afterEach(() => vi.useRealTimers());
describe('API documentation context and teardown', () => {
  it('resets selected-network URL context when returning to the root network', () => {
    const {c, network} = setup();
    expect(c.baseNetworkUrl).toBe('/signet');
    network.next('');
    expect(c.baseNetworkUrl).toBe('');
    network.next('testnet4');
    expect(c.baseNetworkUrl).toBe('/testnet4');
    c.ngOnDestroy();
  });
  it('does not install a delayed scroll listener after destruction', () => {
    vi.useFakeTimers();
    const add = vi.spyOn(window, 'addEventListener');
    const {c} = setup();
    c.ngAfterViewInit();
    c.ngOnDestroy();
    vi.runAllTimers();
    expect(add.mock.calls.filter(([name]) => name === 'scroll')).toEqual([]);
    add.mockRestore();
  });
  it('opens each FAQ question a link points to, without fixing its height', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    document.body.innerHTML = '<div id="one"><div class="endpoint-content"></div></div>';
    const {c} = setup();
    const events = new Subject<Scroll>();
    const visit = (anchor: string, position: [number, number] | null = null) => events.next(new Scroll({} as any, position, anchor));
    (c as any).route = {snapshot: {fragment: 'one'}};
    (c as any).router = {events};
    c.whichTab = 'faq';
    c.ngAfterViewInit();
    vi.runAllTimers();
    expect(c.faqOpen['one']).toBe(true);
    expect(document.getElementById('one')!.style.height).toBe('');
    visit('went-back', [0, 40]);
    expect(c.faqOpen['went-back']).toBeUndefined();
    visit('not-on-this-page');
    vi.runAllTimers();
    expect(c.faqOpen['not-on-this-page']).toBe(true);
    c.ngOnDestroy();
    visit('two');
    expect(c.faqOpen['two']).toBeUndefined();
    vi.restoreAllMocks();
  });
});

