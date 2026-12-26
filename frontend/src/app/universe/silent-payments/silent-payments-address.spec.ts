import { NEVER, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SilentPaymentsAddressComponent } from './silent-payments-address.component';
import { SilentPaymentsPsbtComponent } from './silent-payments-psbt.component';
import { SILENT_PAYMENT_SAMPLE_ADDRESS as address } from './silent-payments-samples';

const page = (answer: any, network = 'mainnet') => {
  const api = { network, networkChanges$: new Subject<string>(), validateAddress$: vi.fn(() => answer), validatePsbt$: vi.fn(() => answer) };
  return { api, view: new SilentPaymentsAddressComponent(api as any, { markForCheck: vi.fn() } as any), psbt: new SilentPaymentsPsbtComponent(api as any, { markForCheck: vi.fn() } as any) };
};
const refused = throwError(() => ({ status: 400, error: { valid: false } })), down = throwError(() => ({ status: 503 }));

describe('Can I pay this address?', () => {
  it('checks a whole address by itself, once', () => {
    const { view, api } = page(of({ valid: true, network: 'mainnet' }));
    view.typed(address.slice(0, -1)); expect(api.validateAddress$).not.toHaveBeenCalled();
    view.typed(address); expect(api.validateAddress$).toHaveBeenCalledTimes(1); expect(view.result?.valid).toBe(true); expect(view.answer).toBeNull();
  });
  it('calls a typo a typo, never an outage', () => {
    const { view } = page(refused); view.typed(address.slice(0, -1) + 'q');
    expect(view.answer).toMatchObject({ kind: 'bad', title: 'Do not pay it' }); expect(view.result).toBeNull();
  });
  it('calls an outage an outage, never a bad address', () => {
    const { view } = page(down); view.typed(address); expect(view.answer?.kind).toBe('down');
  });
  it.each([['t' + address, 'mainnet', 'test address'], [address, 'signet', 'real Bitcoin address']])('warns about the other network', (text, network, words) => {
    const { view } = page(refused, network); view.rawInput = text; view.validate(); expect(view.answer?.text).toContain(words);
  });
  it.each(['bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l', 'bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa?amount=1'])('knows an ordinary address: %s', text => {
    const { view, api } = page(NEVER); view.rawInput = text; view.validate();
    expect(view.answer?.kind).toBe('other'); expect(view.ordinary).not.toContain(':'); expect(api.validateAddress$).not.toHaveBeenCalled();
  });
  it('sends the whole link and shows what it asks for', () => {
    const { view, api } = page(of({ valid: true, network: 'mainnet' })), link = `bitcoin:?sp=${address}&amount=0.001&label=Coffee`;
    view.typed(link); expect(api.validateAddress$).toHaveBeenCalledWith(link); expect(view.amount).toBe('0.001');
    view.typed(`bitcoin:?sp=${address}&amount=0`); expect(view.amount).toBe('');
  });
  it('drops the answer when the text changes', () => {
    const { view } = page(of({ valid: true, network: 'mainnet' })); view.typed(address); view.typed('sp1'); expect(view.result).toBeNull();
  });
  it('tells a damaged PSBT from an outage', () => {
    for (const [answer, text] of [[refused, 'This is not a valid PSBT.'], [down, 'Not available right now.']] as const) {
      const { psbt } = page(answer); psbt.rawPsbt = 'cHNidP8x'; psbt.inspect(); expect(psbt.errorMessage).toBe(text);
    }
  });
  it('never sends text that is not a PSBT, and turns hex into what the server reads', () => {
    const { psbt, api } = page(of({ valid: true, bip375_present: true, bip376_present: false }));
    psbt.rawPsbt = 'abandon abandon about'; psbt.inspect(); expect(api.validatePsbt$).not.toHaveBeenCalled(); expect(psbt.errorMessage).toBe('This is not a valid PSBT.');
    psbt.rawPsbt = '70736274ff00'; psbt.inspect(); expect(api.validatePsbt$).toHaveBeenCalledWith('cHNidP8A'); expect(psbt.headline).toBe('Pays a silent address');
  });
});
