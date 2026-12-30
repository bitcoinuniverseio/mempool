import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService, LnurlEndpoint } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

@Component({
  selector: 'app-payment-lnurl',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="One code, three uses" i18n-heading="@@mempool.connect.u-title"></app-connect-head>
      <section class="panel">
        <ul class="tiles">
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" /></svg><span i18n="@@mempool.connect.u-pay">Pay</span></li>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16" /></svg><span i18n="@@mempool.connect.u-collect">Collect money</span></li>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4h9v16h-9M4 12h11M11 8l4 4-4 4" /></svg><span i18n="@@mempool.connect.u-login">Log in</span></li>
        </ul>
        <p i18n="@@mempool.connect.u-scan">Scan it with a Lightning wallet. The wallet shows you which one it is.</p>
        <a class="btn btn-primary" [routerLink]="'/payments/lightning-address' | relativeUrl" i18n="@@mempool.connect.u-make">Make my own code</a>
      </section>
      <ul class="seen" *ngIf="providers.length" aria-label="Sites" i18n-aria-label="@@mempool.connect.sites"><li *ngFor="let p of providers"><b>{{ p.domain }}</b><span>{{ uses(p) || nothing }}</span></li></ul>
    </div>
  `,
  styles: [CONNECT_STYLES],
})
export class PaymentLnurlComponent implements OnInit, OnDestroy {
  readonly nothing = $localize`:@@mempool.connect.u-none:Nothing seen`;
  loading = true;
  error: string | null = null;
  providers: LnurlEndpoint[] = [];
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
    this.sub = this.paymentApi.getLnurlProviders$().subscribe({
      next: (data) => {
        this.providers = data;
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

  /** Only what was seen to work. */
  uses(p: LnurlEndpoint): string {
    const can = p.capabilities;
    return [can?.lud06_pay && $localize`:@@mempool.connect.u-pay:Pay`, can?.lud03_withdraw && $localize`:@@mempool.connect.u-get:Collect`, can?.lud04_auth && $localize`:@@mempool.connect.u-login:Log in`, can?.lud16_lightning_address && $localize`:@@mempool.connect.u-address:Address`].filter(Boolean).join(', ');
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
