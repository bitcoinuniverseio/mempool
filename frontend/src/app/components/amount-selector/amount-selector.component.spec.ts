import { describe, expect, it, vi } from 'vitest';
import { UntypedFormBuilder } from '@angular/forms';
import { BehaviorSubject, ReplaySubject } from 'rxjs';
import { AmountSelectorComponent } from './amount-selector.component';

describe('AmountSelectorComponent (EXP-WEB-106)', () => {
  const createComponent = (initialMode: 'btc' | 'sats' | 'fiat' = 'btc', network = '') => {
    const viewAmountMode$ = new BehaviorSubject<'btc' | 'sats' | 'fiat'>(initialMode);
    const fiatCurrency$ = new BehaviorSubject<string>('USD');
    const networkChanged$ = new BehaviorSubject<string>(network);
    const conversions$ = new ReplaySubject<Record<string, unknown>>(1);
    const storage = { setValue: vi.fn() };
    const cdr = { markForCheck: vi.fn() };
    const state = {
      viewAmountMode$,
      fiatCurrency$,
      networkChanged$,
      conversions$,
      network,
    };
    const comp = new AmountSelectorComponent(
      new UntypedFormBuilder(),
      state as any,
      storage as any,
      cdr as any,
    );
    comp.ngOnInit();
    return { comp, viewAmountMode$, fiatCurrency$, networkChanged$, conversions$, storage };
  };

  it('keeps fiat disabled and resets persisted fiat mode when the live disabled WebSocket envelope arrives', () => {
    const { comp, conversions$, storage, viewAmountMode$ } = createComponent('fiat', '');
    conversions$.next({
      time: 0,
      USD: -1,
      EUR: -1,
      GBP: -1,
      CAD: -1,
      CHF: -1,
      AUD: -1,
      JPY: -1,
      state: 'disabled',
      observedAt: 1787911200,
      ageSeconds: 9798129,
    });
    expect(comp.fiatAvailable).toBe(false);
    expect(comp.amountForm.get('mode')?.value).toBe('btc');

    // Recover with valid fresh rate, enable fiat, then degrade on stale reconnect
    const now = Math.floor(Date.now() / 1000);
    conversions$.next({ time: now, USD: 95000, EUR: 88000, state: 'ready', ageSeconds: 10 });
    expect(comp.fiatAvailable).toBe(true);
    comp.amountForm.get('mode')?.setValue('fiat');
    comp.changeMode();
    expect(viewAmountMode$.value).toBe('fiat');

    conversions$.next({ time: now, USD: 95000, state: 'stale', ageSeconds: 9798129 });
    expect(comp.fiatAvailable).toBe(false);
    expect(comp.amountForm.get('mode')?.value).toBe('btc');
    expect(storage.setValue).toHaveBeenCalledWith('view-amount-mode', 'btc');
  });

  it('disables fiat when only another currency is positive or network mismatches', () => {
    const { comp, conversions$, fiatCurrency$, networkChanged$ } = createComponent('btc', '');
    const now = Math.floor(Date.now() / 1000);
    conversions$.next({ time: now, USD: -1, EUR: 85000, state: 'ready', ageSeconds: 5 });
    expect(comp.fiatAvailable).toBe(false);

    fiatCurrency$.next('EUR');
    expect(comp.fiatAvailable).toBe(true);

    networkChanged$.next('testnet');
    expect(comp.fiatAvailable).toBe(false);

    networkChanged$.next('liquid');
    expect(comp.fiatAvailable).toBe(true);
  });
});
