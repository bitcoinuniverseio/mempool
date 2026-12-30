import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SAMPLE_ADDRESS, TrackChain, trackChainFor } from './track-address';

const CHAIN_LOGO: Record<TrackChain, string> = {
  bitcoin: '/resources/universe/chains/bitcoin.svg',
  dogecoin: '/resources/universe/chains/dogecoin.png',
  zcash: '/resources/universe/chains/zcash.png',
};

/**
 * One field to start tracking: paste an address, see which chain it is on
 * as you type, press Enter. No account and no chain picker.
 */
@Component({
  selector: 'app-track-address',
  standalone: true,
  imports: [CommonModule],
  providers: [RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<form class="track" [class.has-error]="error" (submit)="submit($event)" novalidate role="search" aria-label="Track a wallet" i18n-aria-label="track.aria">
  <span class="track-chain" aria-hidden="true">
    <img *ngIf="chain; else wallet" [src]="logos[chain]" alt="" width="24" height="24">
    <ng-template #wallet>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/></svg>
    </ng-template>
  </span>
  <label class="visually-hidden" for="track-address-field" i18n="track.label">Wallet address</label>
  <input #field id="track-address-field" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false"
    placeholder="Your address" i18n-placeholder="@@mempool.track.your-address"
    [attr.aria-invalid]="error" aria-describedby="track-address-hint" (input)="onInput(field.value)">
  <button type="submit" class="track-go"><span class="track-word" i18n="track.go">Look up</span><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
</form>
<p id="track-address-hint" class="track-hint" aria-live="polite">
  <ng-container *ngIf="error; else hint"><span class="track-error" i18n="track.error">That is not a Bitcoin, Dogecoin or Zcash address.</span></ng-container>
  <ng-template #hint>
    <span *ngIf="usingSample" class="track-sample" i18n="track.sample-on">Example: Satoshi’s address</span>
    <button *ngIf="showSample && !usingSample" type="button" class="track-try" (click)="useSample()" i18n="track.try">Try an example</button>
  </ng-template>
</p>
`,
  styles: [`
:host { display: block; width: 100%; max-width: clamp(560px, 49.0667vw, 756px); margin: 0 auto; }

.track {
  align-items: center;
  background: var(--u-surface-raised);
  border: 1px solid var(--u-border-strong);
  border-radius: var(--u-radius-pill);
  box-shadow: var(--u-shadow-md);
  display: flex;
  gap: var(--u-space-2);
  padding: 6px 6px 6px var(--u-space-3);
  transition: border-color var(--u-duration-fast), box-shadow var(--u-duration-fast);

  &:focus-within {
    border-color: var(--u-brand);
    box-shadow: 0 0 0 4px var(--u-brand-subtle), var(--u-shadow-md);
  }
  &.has-error { border-color: var(--u-state-unavailable); }
}

.track-chain {
  align-items: center;
  color: var(--u-text-secondary);
  display: inline-flex;
  flex: none;
  height: 28px;
  justify-content: center;
  width: 28px;

  img { animation: track-pop var(--u-duration-fast) var(--u-ease-out); border-radius: 50%; }
}

input {
  background: transparent;
  border: 0;
  color: var(--u-text-primary);
  flex: 1;
  font-family: var(--u-font-data);
  font-size: 0.95rem;
  min-width: 0;
  outline: none;
  padding: 0;
  text-overflow: ellipsis;

  &::placeholder { color: var(--u-text-muted); font-family: var(--u-font-text); }
}

.track-go {
  align-items: center;
  display: inline-flex;
  gap: 6px;
  background: var(--u-brand);
  border: 0;
  border-radius: var(--u-radius-pill);
  color: var(--u-brand-contrast);
  flex: none;
  font-weight: var(--u-weight-bold);
  min-height: 44px;
  padding: 0 var(--u-space-5);
  transition: background-color var(--u-duration-fast), transform var(--u-duration-fast);

  &:hover { background: var(--u-brand-hover); transform: translateY(-1px); }
  &:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
}

// On a phone the arrow alone leaves room for the hint. The word stays for screen readers.
@media (max-width: 480px) {
  .track-go { justify-content: center; padding: 0; width: 44px; }
  .track-word { clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
}

.track-hint {
  font-size: var(--u-text-sm);
  margin: var(--u-space-2) 0 0;
  min-height: 1.5em;
  text-align: center;
}
.track-error { color: var(--u-state-unavailable); }
.track-sample {
  background: var(--u-surface-sunken);
  border: 1px dashed var(--u-border-strong);
  border-radius: var(--u-radius-pill);
  color: var(--u-text-secondary);
  padding: 2px 10px;
}
.track-try {
  background: none;
  border: 0;
  color: var(--u-brand);
  font-weight: var(--u-weight-semibold);
  padding: 0;
  text-decoration: underline;
  text-underline-offset: 3px;

  &:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
}

@keyframes track-pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }

@media (prefers-reduced-motion: reduce) {
  .track, .track-go, .track-chain img { animation: none; transition: none; }
}
`],
})
export class TrackAddressComponent {
  /** Shows the "Try an example" link under the field. */
  @Input() showSample = true;
  @ViewChild('field') field: ElementRef<HTMLInputElement>;

  chain: TrackChain | null = null;
  error = false;
  usingSample = false;
  readonly logos = CHAIN_LOGO;

  private readonly router = inject(Router);
  private readonly relativeUrl = inject(RelativeUrlPipe);
  private readonly cd = inject(ChangeDetectorRef);

  onInput(value: string): void {
    this.chain = trackChainFor(value);
    this.error = false;
    this.usingSample = value.trim() === SAMPLE_ADDRESS;
  }

  useSample(): void {
    const input = this.field.nativeElement;
    input.value = SAMPLE_ADDRESS;
    this.onInput(SAMPLE_ADDRESS);
    input.focus();
  }

  submit(event: Event): void {
    event.preventDefault();
    const value = this.field.nativeElement.value.trim();
    const chain = trackChainFor(value);
    if (!chain) {
      this.error = value.length > 0;
      this.field.nativeElement.focus();
      this.cd.markForCheck();
      return;
    }
    // Open the address page first: balance and history at once, with a
    // Track button there to save it.
    const base = chain === 'bitcoin' ? '/address' : `/${chain}/address`;
    void this.router.navigate([this.relativeUrl.transform(base), value]);
  }
}
