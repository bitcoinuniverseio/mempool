import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService, NwcRelay } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

@Component({
  selector: 'app-payment-nwc',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="Let an app pay for you" i18n-heading="@@mempool.connect.n-title"></app-connect-head>
      <section class="panel">
        <svg class="picture" viewBox="0 0 340 130" role="img" aria-label="An app asks, your wallet checks your limit, then pays." i18n-aria-label="@@mempool.connect.n-picture">
          <rect x="16" y="20" width="58" height="90" rx="10" /><path d="M30 44h30M30 58h30M30 72h18" />
          <path class="hot" d="M88 65h40M120 57l8 8-8 8M212 65h40M244 57l8 8-8 8" />
          <circle class="ring" cx="170" cy="65" r="34" /><path class="hot" d="M150 74a20 20 0 1 1 40 0M170 74l9-12" />
          <rect x="266" y="34" width="60" height="62" rx="10" /><path d="M306 58h20v16h-20a8 8 0 0 1 0-16M266 48l44-20v6" />
        </svg>
        <ol><li i18n="@@mempool.connect.n-asks">App asks</li><li i18n="@@mempool.connect.n-limit">Your limit</li><li i18n="@@mempool.connect.n-pays">Wallet pays</li></ol>
        <a class="btn btn-primary" [routerLink]="'/payments/nwc/inspect' | relativeUrl" i18n="@@mempool.connect.check-connection">Check a connection</a>
        <a class="plain" [routerLink]="'/payments/nwc/compatibility' | relativeUrl" i18n="@@mempool.connect.n-what">What can an app ask?</a>
      </section>
      <ul class="seen" *ngIf="relays.length" aria-label="Relays" i18n-aria-label="@@mempool.connect.relays"><li *ngFor="let r of relays"><b>{{ r.url }}</b><span [class.good]="r.is_reachable" [class.bad]="!r.is_reachable">{{ r.is_reachable ? words.on : words.off }}</span><span *ngIf="r.is_reachable && r.latency_ms >= 0">, {{ r.latency_ms }} ms</span></li></ul>
    </div>
  `,
  styles: [CONNECT_STYLES, `
    .picture { color: var(--u-text-muted); max-width: 440px; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .ring { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    ol { display: grid; font-weight: 600; grid-template-columns: repeat(3, 1fr); list-style: none; margin: -8px 0 0; max-width: 440px; padding: 0; width: 100%; }
    .plain { align-items: center; color: var(--u-text-primary); display: inline-flex; min-height: 44px; text-decoration: underline; }
  `],
})
export class PaymentNwcComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    on: $localize`:@@mempool.connect.online:Online`,
    off: $localize`:@@mempool.connect.unreached:Not reached`,
  };
  loading = true;
  error: string | null = null;
  relays: NwcRelay[] = [];
  private sub?: Subscription;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.paymentApi.getRelays$().subscribe({
      next: (data) => {
        this.relays = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
