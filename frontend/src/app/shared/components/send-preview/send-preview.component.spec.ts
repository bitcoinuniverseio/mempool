// @vitest-environment jsdom
import 'zone.js';
import 'zone.js/testing';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '@app/services/api.service';
import { StateService } from '@app/services/state.service';
import { SendPreviewComponent } from './send-preview.component';
import { asCoins, feeOf, readDraft } from './send-preview';

try { TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting()); } catch { /* already set up */ }

const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => Math.floor(n / 256 ** i) % 256).map(b => b.toString(16).padStart(2, '0')).join('');
const key = (byte: string) => '0014' + byte.repeat(20);
const out = (sats: number, script: string) => le(sats, 8) + le(script.length / 2, 1) + script;
/** One coin in, the given outputs, a signature that is only there to be counted. */
const signed = (...outs: string[]) => '02000000' + '0001' + '01' + 'ab'.repeat(32) + '01000000' + '00' + 'ffffffff' + le(outs.length, 1) + outs.join('') + '01' + '02aabb' + '00000000';
const unsigned = '02000000' + '01' + 'ab'.repeat(32) + '01000000' + '00' + 'ffffffff' + '01' + out(5_000_000, key('11')) + '00000000';
/** One signed coin and one open output, which is spent with nothing on it. */
const mixed = '02000000' + '0001' + '02' + 'ab'.repeat(32) + '01000000' + '00' + 'ffffffff' + 'cd'.repeat(32) + '00000000' + '00' + 'ffffffff' + '01' + out(5_000_000, key('11')) + '01' + '02aabb' + '00' + '00000000';
const two = signed(out(5_000_000, key('11')), out(1_000_000, key('22')));

function render(hex: string, prevouts: () => unknown = () => of([])) {
  const getPrevouts$ = vi.fn(prevouts);
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ApiService, useValue: { getPrevouts$ } },
    { provide: StateService, useValue: { network: '', env: { BASE_MODULE: 'mempool', ROOT_NETWORK: '' } } }] });
  TestBed.overrideComponent(SendPreviewComponent, { set: { styleUrls: [], styles: [] } });
  const view = TestBed.createComponent(SendPreviewComponent);
  view.componentInstance.network = ''; view.componentInstance.hex = hex; view.detectChanges();
  const page = view.nativeElement as HTMLElement;
  const press = (text: string) => { [...page.querySelectorAll('button')].find(b => b.textContent?.includes(text))!.click(); view.detectChanges(); };
  return { page, press, getPrevouts$, view, text: () => page.textContent!.replace(/\s+/g, ' ') };
}

describe('who gets the money, before it is sent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads a signed payment and says what everything else is', () => {
    expect(readDraft('', '').kind).toBe('empty');
    expect(readDraft('zz', '').kind).toBe('unreadable');
    expect(readDraft(two.slice(0, -4), '').kind).toBe('unreadable');
    expect(readDraft(unsigned, '')).toEqual({ kind: 'unsigned', file: false });
    expect(readDraft('cHNidP8BAHECAAAA', '')).toEqual({ kind: 'unsigned', file: true });
    const draft = readDraft(` ${two}\n`, '');
    expect(draft.kind === 'payment' && draft.payment.targets.map(t => t.sats)).toEqual([5_000_000, 1_000_000]);
    expect(draft.kind === 'payment' && draft.payment.targets[0].address).toMatch(/^bc1q/);
  });

  it('draws a finished payment that also spends a coin needing no signature', () => {
    const { text } = render(mixed);
    expect(text()).toContain('0.05 BTC'); expect(text()).toContain('Some need none');
    expect(text()).not.toContain('Not signed yet');
  });

  it('asks for many coins in groups the server accepts', () => {
    const many = '02000000' + '0001' + le(101, 1) + Array.from({ length: 101 }, (_, i) => 'ab'.repeat(32) + le(i, 4) + '00' + 'ffffffff').join('') + '01' + out(5_000_000, key('11')) + ('01' + '02aabb').repeat(101) + '00000000';
    const { press, getPrevouts$, text } = render(many);
    getPrevouts$.mockImplementation(((coins: unknown[]) => of(coins.map(() => ({ prevout: { value: 50_000 } })))) as never);
    press('Show the fee');
    expect(getPrevouts$.mock.calls.map(call => (call as unknown[][])[0].length)).toEqual([100, 1]);
    expect(text()).toContain('0.0005 BTC');
  });

  it('speaks of a spent coin only when the server looked and did not find it', () => {
    const gone = render(two, () => of([null])); gone.press('Show the fee');
    expect(gone.text()).toContain('may already be spent');
    TestBed.resetTestingModule();
    const down = render(two, () => throwError(() => ({ status: 503 }))); down.press('Show the fee');
    expect(down.text()).toContain('We could not find the fee.'); expect(down.text()).not.toContain('spent');
  });

  it('writes amounts without rounding', () => {
    expect([0, 1, 5_000_000, 100_000_000, 2_099_999_997_690_000].map(asCoins)).toEqual(['0', '0.00000001', '0.05', '1', '20,999,999.9769']);
  });

  it('gives a fee only when every coin was found', () => {
    const draft = readDraft(two, ''); if (draft.kind !== 'payment') { throw new Error('payment'); }
    const coin = (value: unknown) => ({ prevout: { value }, unconfirmed: false });
    expect(feeOf(draft.payment, [coin(6_001_000)])).toMatchObject({ sats: 1000, high: false });
    expect(feeOf(draft.payment, [coin(6_500_000)])).toMatchObject({ sats: 500_000, high: true });
    for (const wrong of [[null], [], [coin(5)], [coin('6001000')], {}, null]) { expect(feeOf(draft.payment, wrong)).toBeNull(); }
  });

  it('shows each payee and asks no server until the fee button is pressed', () => {
    const { page, press, getPrevouts$, text } = render(two, () => of([{ prevout: { value: 6_001_000 } }]));
    expect(page.querySelectorAll('li')).toHaveLength(2);
    expect(text()).toContain('0.05 BTC'); expect(text()).toContain('0.01 BTC');
    expect(getPrevouts$).not.toHaveBeenCalled();
    press('Show the fee');
    expect(getPrevouts$).toHaveBeenCalledWith([{ txid: 'ab'.repeat(32), vout: 1 }]);
    expect(text()).toContain('0.00001 BTC');
  });

  it('never shows a fee it could not find', () => {
    const { press, text } = render(two, () => throwError(() => new Error('down')));
    press('Show the fee');
    expect(text()).toContain('We could not find the fee');
    expect(text()).not.toContain('sat/vB');
  });

  it('forgets the old fee when another payment is pasted', () => {
    const { press, view, text } = render(two, () => of([{ prevout: { value: 6_001_000 } }]));
    press('Show the fee');
    view.componentRef.setInput('hex', signed(out(7_000_000, key('33')))); view.detectChanges();
    expect(text()).toContain('0.07 BTC'); expect(text()).toContain('Show the fee'); expect(text()).not.toContain('sat/vB');
  });

  it('does not talk about sending where a payment is only checked', () => {
    const { view, page, text } = render('');
    expect(text()).toContain('In a block');
    view.componentRef.setInput('checking', true); view.detectChanges();
    expect(text()).not.toContain('Send'); expect(page.querySelectorAll('svg')).toHaveLength(1);
  });

  it('folds a long list and opens it', () => {
    const { page, press } = render(signed(...Array.from({ length: 9 }, (_, i) => out(1000 + i, key('4' + i)))));
    expect(page.querySelectorAll('li:not(.all)')).toHaveLength(4);
    press('Show 5 more');
    expect(page.querySelectorAll('li:not(.all)')).toHaveLength(9);
  });

  it.each([['text', two + '\n', two], ['bytes', Uint8Array.from(two.match(/../g)!, b => parseInt(b, 16)), two]])('opens a file saved as %s', async (_, body, expected) => {
    const { view } = render('');
    const got = vi.fn(); view.componentInstance.loaded.subscribe(got);
    const data = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    await view.componentInstance.open({ target: { files: [{ size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length) }], value: 'x' } } as never);
    expect(got).toHaveBeenCalledWith(expected);
  });
});
