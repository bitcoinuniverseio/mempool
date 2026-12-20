import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { Subscription } from 'rxjs';
import { StorageService } from '@app/services/storage.service';
import { StateService } from '@app/services/state.service';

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
    this.subs.push(
      this.stateService.viewAmountMode$.subscribe((mode) => {
        const effective = mode === 'fiat' && !this.fiatAvailable ? 'btc' : mode;
        this.amountForm.get('mode')?.setValue(effective);
        this.cdr.markForCheck();
      }),
      this.stateService.conversions$.subscribe((conversions) => {
        const available = !!conversions && Object.entries(conversions).some(
          ([key, val]) => key !== 'time' && typeof val === 'number' && Number.isFinite(val) && val > 0,
        );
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
