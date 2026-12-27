import { describe, expect, it, vi } from 'vitest';
import { lightningAddress } from './payment-lightning-address.component';
import { PaymentNwcInspectComponent } from './payment-nwc-inspect.component';
import { PaymentZapsComponent } from './payment-zaps.component';
import { of } from 'rxjs';

describe('reading a Lightning address', () => {
  it.each([['Alice@Wallet.com ', 'alice', 'wallet.com'], ['lightning:a.b+tips@pay.example.org', 'a.b+tips', 'pay.example.org']])('reads %s', (typed, name, host) => {
    expect(lightningAddress(typed)).toEqual({ name, host });
  });
  it.each(['', 'alice', 'alice@localhost', 'alice@127.0.0.1', 'a b@wallet.com', 'alice@wallet.com/x', 'alice@-x.com'])('refuses %s', typed => {
    expect(lightningAddress(typed)).toBeNull();
  });
});

describe('checking a wallet connection', () => {
  it('starts empty, labels the example, and forgets the secret after a check', () => {
    const page = new PaymentNwcInspectComponent();
    expect(page.uriInput).toBe('');
    page.loadSample(); page.inspectUri();
    expect(page.sample).toBe(true);
    expect(page.report?.valid).toBe(true);
    expect(page.uriInput).toBe('');
    expect(JSON.stringify(page.report)).not.toContain('112233445566');
  });
});

describe('checking a zap', () => {
  it('never sends a signature the visitor did not give', () => {
    const verifyZap$ = vi.fn(() => of({ is_valid_zap: false }));
    const page = new PaymentZapsComponent({ verifyZap$ } as never, { markForCheck() {} } as never);
    page.loadSample(); page.verifyZap();
    expect(Object.keys(verifyZap$.mock.calls[0][0] as object)).toEqual(['zap_request_json', 'invoice_description_hash']);
    page.edited();
    expect(page.report).toBeNull();
  });
});
