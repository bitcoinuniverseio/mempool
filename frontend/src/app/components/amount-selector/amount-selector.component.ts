import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { combineLatest, of, startWith, Subscription } from 'rxjs';
import { StorageService } from '@app/services/storage.service';
import { StateService } from '@app/services/state.service';
import { hasValidFiatRate } from '@app/shared/fiat-conversions';

@Component({
  selector: 'app-amount-selector',
  templateUrl: './amount-selector.component.html',
  styleUrls: ['./amount-selector.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AmountSelectorComponent implements OnInit, OnDestroy {
  amountForm: UntypedFormGroup;
  modes = ['btc', 'sats', 'fiat'];
  fiatAvailable = false;
  private subs: Subscription[] = [];

  constructor(
    private formBuilder: UntypedFormBuilder,
    private stateService: StateService,
    private storageService: StorageService,
    private cdr: ChangeDetectorRef,
  ) { }

  ngOnInit() {
    this.amountForm = this.formBuilder.group({
      mode: ['btc']
    });
    const currency$ = this.stateService.fiatCurrency$ ?? of('USD');
    const network$ = this.stateService.networkChanged$
      ? this.stateService.networkChanged$.pipe(startWith(this.stateService.network || ''))
      : of(this.stateService.network || '');
    this.subs.push(
      this.stateService.viewAmountMode$.subscribe((mode) => {
        const effective = mode === 'fiat' && !this.fiatAvailable ? 'btc' : mode;
        this.amountForm.get('mode')?.setValue(effective);
        this.cdr.markForCheck();
      }),
      combineLatest([this.stateService.conversions$, currency$, network$]).subscribe(([conversions, currency, network]) => {
        const available = hasValidFiatRate(conversions, currency, network);
        if (this.fiatAvailable !== available) {
          this.fiatAvailable = available;
          if (!available && this.amountForm.get('mode')?.value === 'fiat') {
            this.amountForm.get('mode')?.setValue('btc');
            this.storageService.setValue('view-amount-mode', 'btc');
            this.stateService.viewAmountMode$.next('btc');
          }
          this.cdr.markForCheck();
        }
      }),
    );
  }

  ngOnDestroy() {
    this.subs.forEach((s) => s.unsubscribe());
  }

  changeMode() {
    const newMode = this.amountForm.get('mode')?.value;
    if (newMode === 'fiat' && !this.fiatAvailable) {
      this.amountForm.get('mode')?.setValue('btc');
      return;
    }
    this.storageService.setValue('view-amount-mode', newMode);
    this.stateService.viewAmountMode$.next(newMode);
  }
}
