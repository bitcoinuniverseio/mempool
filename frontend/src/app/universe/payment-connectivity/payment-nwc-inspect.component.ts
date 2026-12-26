import { Component, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { inspectNwcUri, NwcInspection } from './nwc-uri';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

@Component({
  selector: 'app-payment-nwc-inspect',
  standalone: true,
  imports: [CommonModule, FormsModule, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="Check a connection"></app-connect-head>
      <section class="panel" aria-live="polite">
        <svg class="picture" viewBox="0 0 48 48" aria-hidden="true" [class.good]="report?.valid" [class.bad]="report && !report.valid"><circle cx="24" cy="24" r="20" /><path *ngIf="!report" d="M20 28l8-8M18 23l-3 3a5 5 0 0 0 7 7l3-3M30 25l3-3a5 5 0 0 0-7-7l-3 3" /><path *ngIf="report" [attr.d]="report.valid ? 'M15 25l6 6 12-14' : 'M17 17l14 14M31 17 17 31'" /></svg>
        <span *ngIf="sample && report" class="u-sample-badge">Sample data</span>
        <ng-container *ngIf="report as found">
          <h2>{{ found.valid ? 'The link is complete' : 'This link does not work' }}</h2>
          <ng-container *ngIf="found.valid">
            <p><b>Whoever has it can use your wallet.</b> Set a limit in the wallet.</p>
            <p>It talks through {{ hosts }}.</p>
            <details><summary>Details</summary><dl><dt>Wallet key</dt><dd>{{ found.wallet_service_pubkey }}</dd><dt>Link, secret hidden</dt><dd>{{ found.masked_uri }}</dd></dl></details>
          </ng-container>
          <p *ngIf="!found.valid">Copy the whole link from your wallet and try again.</p>
        </ng-container>
        <form (ngSubmit)="inspectUri()">
          <label for="nwc-uri-input">Connection link</label>
          <textarea id="nwc-uri-input" name="link" class="form-control" rows="3" [(ngModel)]="uriInput" (ngModelChange)="sample = false; clearResult()" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="nostr+walletconnect://"></textarea>
          <button class="btn btn-primary" type="submit" [disabled]="inspecting || !uriInput.trim()">Check</button>
          <button *ngIf="!uriInput && !report" class="btn btn-outline-secondary" type="button" (click)="loadSample(); inspectUri()">Try an example</button>
        </form>
        <p class="stays"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" /></svg>Stays on this device</p>
      </section>
    </div>
  `,
  styles: [CONNECT_STYLES, `
    .picture { color: var(--u-text-muted); height: 96px; width: 96px; }
    .picture.good { color: var(--u-state-proven); }
    .picture.bad { color: var(--u-state-unavailable); }
    textarea { font-family: monospace; }
    .stays { align-items: center; display: flex; font-weight: 600; gap: 8px; }
    .stays svg { height: 24px; width: 24px; }
  `],
})
export class PaymentNwcInspectComponent implements OnDestroy {
  uriInput = '';
  inspecting = false;
  report: NwcInspection | null = null;

  /** Set while the example, not the visitor's own link, is on screen. */
  sample = false;

  get hosts(): string { return (this.report?.relays ?? []).map(relay => new URL(relay).host).join(', '); }

  loadSample(): void {
    this.clearResult();
    this.sample = true;
    this.uriInput =
      'nostr+walletconnect://79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798?relay=wss%3A%2F%2Frelay.example.invalid&secret=112233445566778899aabbccddeeff00112233445566778899aabbccddeeff00';
  }

  inspectUri(): void {
    this.inspecting = true;
    this.report = null;

    try { this.report = inspectNwcUri(this.uriInput); }
    finally { this.uriInput = ''; this.inspecting = false; }
  }

  clearResult(): void {
    this.report = null;
    this.inspecting = false;
  }

  ngOnDestroy(): void {
    this.uriInput = '';
    this.clearResult();
  }
}
