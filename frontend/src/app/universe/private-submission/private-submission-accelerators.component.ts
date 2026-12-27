import { Subscription } from 'rxjs';
import { SUBMISSION_STYLES, SubmissionHeadComponent } from './submission-look';
import { validProvider } from './submission-validation';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import {
  classifyLoadFailure,
  loadFailureMessage,
} from '@app/shared/load-state';
import {
  AcceleratorDirectoryRef,
  AcceleratorProvider,
  PrivateSubmissionApiService,
} from './private-submission.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-private-submission-accelerators',
  standalone: true,
  imports: [SubmissionHeadComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <app-submission-head heading="Speed up a payment" i18n-heading="@@mempool.paid-speed.speed-up-a-payment"></app-submission-head>
      <div class="ways">
        <section class="panel"><svg class="picture way" viewBox="0 0 120 80" aria-hidden="true"><rect x="22" y="8" width="38" height="64" rx="8" /><path d="M34 62h14" /><path class="hot" d="M88 66V22M72 38l16-16 16 16" /></svg><h2 i18n="@@mempool.paid-speed.you-sent-it">You sent it</h2><p i18n="@@mempool.paid-speed.raise-the-fee-in-your-wallet-look">Raise the fee in your wallet. Look for "bump fee" or "speed up".</p></section>
        <section class="panel"><svg class="picture way" viewBox="0 0 120 80" aria-hidden="true"><circle cx="32" cy="40" r="20" /><circle class="hot fill" cx="88" cy="40" r="20" /><path class="hot" d="M52 40h16M78 40h20M88 30v20" /></svg><h2 i18n="@@mempool.paid-speed.you-are-getting-it">You are getting it</h2><p i18n="@@mempool.paid-speed.spend-it-to-yourself-with-a-higher">Spend it to yourself with a higher fee. Both go together.</p></section>
      </div>
      <section class="panel"><a class="btn btn-primary" [routerLink]="'/mempool/submission' | relativeUrl" i18n="@@mempool.stuck.title">Is my payment stuck?</a><a class="btn btn-outline-secondary" [routerLink]="'/' | relativeUrl" i18n="@@mempool.paid-speed.see-today-s-fees">See today's fees</a></section>

      <ng-container *ngIf="providers.length">
        <h2 class="mid" i18n="@@mempool.paid-speed.paid-services">Paid services</h2>
        <ul class="cards">
          <li *ngFor="let p of providers"><h2>{{ p.name }}</h2><p>{{ healthLabel(p) }}</p>
            <dl><dt i18n="@@mempool.stuck.lowest">Lowest fee</dt><dd>{{ p.minimum_fee_sats | number }} sats</dd><dt i18n="@@mempool.paid-speed.pay-with">Pay with</dt><dd>{{ p.payment_methods?.join(', ') || txt.notSaid }}</dd><dt i18n="@@mempool.paid-speed.miners-it-names">Miners it names</dt><dd>{{ p.partner_mining_claims?.length ? p.partner_mining_claims.join(', ') : txt.none }}</dd></dl>
            <a [routerLink]="['/mempool/accelerator' | relativeUrl, p.provider_id]"><ng-container i18n="@@mempool.common.details">Details</ng-container><span class="visually-hidden"> of {{ p.name }}</span></a>
          </li>
        </ul>
        <p class="mid" i18n="@@mempool.paid-speed.what-each-service-says-about-itsel">What each service says about itself. We have not checked it.</p>
      </ng-container>
      <p *ngIf="loadError || (loaded && !providers.length)" class="mid" role="status" i18n="@@mempool.paid-speed.we-do-not-list-any-paid-service-ye">We do not list any paid service yet.</p>
    </div>
  `,
  styles: [SUBMISSION_STYLES, `
    .ways { display: grid; gap: 0 16px; margin: 0 auto; max-width: 960px; }
    .panel { max-width: 960px; }
    .ways .panel { margin: 0 0 16px; }
    .way { color: var(--u-text-secondary); height: 112px; stroke-width: 3; width: 168px; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-brand-subtle); }
    .mid { margin: 8px 0 16px; text-align: center; }
    @media (min-width: 768px) { .ways { grid-template-columns: 1fr 1fr; } }
  `],
})
export class PrivateSubmissionAcceleratorsComponent
  implements OnInit, OnDestroy
{
  /** Words the page switches between. */
  readonly txt = {
    notSaid: $localize`:@@mempool.fast-list.not-said:Not said`,
    none: $localize`:@@mempool.stuck.none:None`,
  };
  private request?: Subscription;
  private networkSub?: Subscription;
  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.networkSub?.unsubscribe();
  }
  public providers: AcceleratorProvider[] = [];
  public directory: AcceleratorDirectoryRef | null = null;
  public network: string | null = null;
  public loaded = false;
  public loadError: string | null = null;

  constructor(private api: PrivateSubmissionApiService) {}

  public ngOnInit(): void {
    this.networkSub = this.api.network$.subscribe(() => {
      this.request?.unsubscribe();
      this.providers = [];
      this.directory = null;
      this.network = null;
      this.loaded = false;
      this.loadError = null;
      this.request = this.api.listAccelerators$().subscribe({
        // The contract is an envelope; a bare array or anything else is malformed.
        next: (res) => {
          if (
            !res ||
            !Array.isArray(res.providers) ||
            !res.providers.every(validProvider)
          ) {
            this.providers = [];
            this.loaded = false;
            this.loadError = loadFailureMessage('malformed');
            return;
          }
          this.providers = res.providers;
          this.directory = res.directory ?? null;
          this.network = res.network ?? null;
          this.loaded = true;
          this.loadError = null;
        },
        error: (err) => {
          this.providers = [];
          this.loaded = false;
          this.loadError =
            loadFailureMessage(classifyLoadFailure(err));
        },
      });
    });
  }

  /** A null expires_at is a key with no end of validity, not an expired one. */
  public isExpired(provider: AcceleratorProvider): boolean {
    if (provider.expires_at === null || provider.expires_at === undefined) {
      return false;
    }
    const expires = Date.parse(provider.expires_at);
    return !Number.isFinite(expires) || expires <= Date.now();
  }

  /** What we may say about it. "Online" is the service's own word, so it is marked as such. */
  public healthLabel(provider: AcceleratorProvider): string {
    if (this.isExpired(provider)) { return 'Expired'; }
    return provider.health_status === 'unmeasured' ? 'Not measured' : 'It says: ' + provider.health_status;
  }
}
