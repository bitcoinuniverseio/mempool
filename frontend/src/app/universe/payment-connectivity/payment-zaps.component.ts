import { Component, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService } from './payment-connectivity.service';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

@Component({
  selector: 'app-payment-zaps',
  standalone: true,
  imports: [CommonModule, FormsModule, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="Check a zap"></app-connect-head>
      <section class="panel" aria-live="polite">
        <svg class="picture" viewBox="0 0 300 110" role="img" aria-label="A post, a Lightning tip and its receipt.">
          <rect x="14" y="20" width="76" height="70" rx="12" /><path d="M28 42h48M28 56h48M28 70h26" />
          <path class="hot" d="M104 55h26M170 55h26" /><path class="hot fill" d="M156 25 138 58h13l-3 27 18-34h-13z" />
          <path d="M212 20h62v70l-10-7-10 7-11-7-10 7-11-7-10 7zM226 42h34M226 56h34" />
        </svg>
        <span *ngIf="sampleLoaded" class="u-sample-badge">Sample data</span>
        <h2 *ngIf="verifying">Checking…</h2>
        <h2 *ngIf="report" [class.good]="report.is_valid_zap === true" [class.bad]="report.is_valid_zap !== true">{{ report.is_valid_zap === true ? 'The bill was made for this zap' : 'The bill was not made for this zap' }}</h2>
        <div *ngIf="error" role="alert"><h2>{{ error }}</h2></div>
        <form (ngSubmit)="verifyZap()">
          <label for="payment-zaps-request">Zap request</label>
          <textarea id="payment-zaps-request" name="request" class="form-control" rows="4" spellcheck="false" autocomplete="off" [(ngModel)]="zapRequestJson" (ngModelChange)="edited()"></textarea>
          <label for="payment-zaps-description-hash">Code in the bill</label>
          <input type="text" class="form-control" id="payment-zaps-description-hash" name="hash" spellcheck="false" autocomplete="off" placeholder="Description hash" [(ngModel)]="descriptionHash" (ngModelChange)="edited()">
          <button class="btn btn-primary" type="submit" [disabled]="verifying || !zapRequestJson.trim() || !descriptionHash.trim()">Check</button>
          <button *ngIf="!zapRequestJson" class="btn btn-outline-secondary" type="button" (click)="loadSample()">Try an example</button>
        </form>
      </section>
    </div>
  `,
  styles: [CONNECT_STYLES, `
    .picture { color: var(--u-text-muted); max-width: 400px; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-brand-subtle); }
    .form-control { font-family: monospace; }
  `],
})
export class PaymentZapsComponent {
  zapRequestJson = '';
  descriptionHash = '';
  verifying = false;
  report: any = null;
  error: string | null = null;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  sampleLoaded = false;

  /** A changed form no longer has the answer that is on screen. */
  edited(): void { this.sampleLoaded = false; this.report = null; this.error = null; }

  loadSample(): void {
    this.edited();
    this.zapRequestJson = '{"kind":9734,"created_at":1788500000,"content":"Great post","tags":[["amount","21000"]],"pubkey":"3bf0c63fcb93463407af97b5e097194fd1871b737112046479fe523e42b0f0c7"}';
    this.descriptionHash = '75e835070dca4717e7f9604633cf4b8c0112e07743b8457ec55d52130d84c96e';
    this.sampleLoaded = true;
    this.cdr.markForCheck();
  }

  verifyZap(): void {
    this.verifying = true;
    this.report = null;
    this.error = null;

    this.paymentApi
      .verifyZap$({
        zap_request_json: this.zapRequestJson,
        invoice_description_hash: this.descriptionHash,
      })
      .subscribe({
        next: (res) => {
          this.report = res;
          this.verifying = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.verifying = false;
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.cdr.markForCheck();
        },
      });
  }
}
