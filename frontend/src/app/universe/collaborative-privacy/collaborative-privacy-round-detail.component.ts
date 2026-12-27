import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { CollaborativePrivacyApiService, CollaborativeRound } from './collaborative-privacy.service';
import { MIX_STYLES, btcOf, howSure, wayToMix } from './mix-look';

/** Coins drawn at once. A bigger crowd is said in the caption. */
const MOST = 60;

@Component({
  selector: 'app-collaborative-privacy-round-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl mix">
      <h1>{{ round ? mixOf(btc(round.registered_amount_sats)) : say.aMix }}</h1>
      <ng-container *ngIf="!round">
        <p *ngIf="off || loadError === noRound" class="lead-in" role="status">{{ off ? say.weDoNotFollowSingleMixesYetYo : noRound }}</p>
        <app-page-state [loading]="loading" [error]="!off && loadError !== noRound && loadError && say.off" (retry)="load()"></app-page-state>
      </ng-container>
      <ng-container *ngIf="round as r">
        <p class="lead-in">{{ sure(r.classification) }}</p>
        <figure>
          <div class="crowd" aria-hidden="true"><i *ngFor="let coin of coins; let first = first" [class.one]="first"></i></div>
          <figcaption>{{ crowd > 1 ? hides(crowd) : say.theCrowdIsNotKnown }}</figcaption>
        </figure>
        <ul class="cards"><li><dl>
          <dt i18n="@@mempool.mix-one.way-to-mix">Way to mix</dt><dd>{{ way(r.protocol) }}</dd>
          <dt i18n="@@mempool.ms-lock.now">Now</dt><dd>{{ r.phase === 'ended' ? say.finished : say.stillGoing }}</dd>
          <dt i18n="@@mempool.mix-one.coins-in">Coins in</dt><dd>{{ (r.input_count | number) || say.notKnown }}</dd>
          <dt i18n="@@mempool.mix-one.coins-out">Coins out</dt><dd>{{ (r.output_count | number) || say.notKnown }}</dd>
          <dt i18n="@@mempool.mix-one.network-fee">Network fee</dt><dd>{{ btc(r.mining_fee_sats) }}</dd>
          <dt i18n="@@mempool.mix-one.mixing-fee">Mixing fee</dt><dd>{{ btc(r.coordinator_fee_sats) }}</dd>
          <ng-container *ngIf="r.completed_at_utc || r.started_at_utc as when"><dt>{{ r.completed_at_utc ? say.ended : say.started }}</dt><dd>{{ when | date:'d MMM y, HH:mm' }}</dd></ng-container>
        </dl></li></ul>
      </ng-container>
      <nav aria-label="Next" i18n-aria-label="@@mempool.mix-wabi.next">
        <a *ngIf="round?.final_txid" class="main" [routerLink]="['/tx/' | relativeUrl, round.final_txid]" i18n="@@mempool.ark.see-payment">See the payment</a>
        <a [class.main]="!round?.final_txid" [routerLink]="'/privacy/collaborative/inspect' | relativeUrl" i18n="@@mempool.mix.was-my-payment-mixed">Was my payment mixed?</a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" i18n="@@mempool.mix-wabi.back-to-coinjoin">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [MIX_STYLES, `
    .crowd { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 0 auto; max-width: 440px; }
    .crowd i { background: var(--u-surface-inset); border: 2px solid var(--u-text-secondary); border-radius: 50%; height: 26px; width: 26px; }
    .crowd .one { background: var(--u-brand); border-color: var(--u-brand); }
    @media (min-width: 576px) { nav a:first-child:nth-last-child(3) { grid-column: 1 / -1; } }
  `],
})
export class CollaborativePrivacyRoundDetailComponent implements OnInit, OnDestroy {
  mixOf(amount: string): string { return $localize`:@@mempool.mix-one.of:A mix of ${amount}:n:`; }
  hides(count: number): string { return $localize`:@@mempool.mix-one.hides:Each equal coin hides among ${count.toLocaleString('en-US')}:n:`; }
  /** Words the page switches between. */
  readonly say = {
    aMix: $localize`:@@mempool.mix-one.a-mix:A mix`,
    weDoNotFollowSingleMixesYetYo: $localize`:@@mempool.mix-one.we-do-not-follow-single-mixes-yet-yo:We do not follow single mixes yet. You can still check a payment.`,
    off: $localize`:@@mempool.common.off:Not available right now.`,
    theCrowdIsNotKnown: $localize`:@@mempool.mix-one.the-crowd-is-not-known:The crowd is not known`,
    finished: $localize`:@@mempool.mix-one.finished:Finished`,
    stillGoing: $localize`:@@mempool.mix-one.still-going:Still going`,
    notKnown: $localize`:@@mempool.absp.not-known:Not known`,
    ended: $localize`:@@mempool.mix-one.ended:Ended`,
    started: $localize`:@@mempool.mix-one.started:Started`,
  };
  readonly noRound = $localize`:@@mempool.mix-one.no-mix-in-this-link:No mix in this link.`;
  readonly btc = btcOf;
  readonly sure = howSure;
  readonly way = wayToMix;
  round: CollaborativeRound | null = null;
  loading = false;
  loadError: string | null = null;
  /** Nobody watches mixes for us yet, which is not a failed read. */
  off = false;
  private roundId = '';
  private context?: Subscription;
  private request?: Subscription;

  constructor(private route: ActivatedRoute, private api: CollaborativePrivacyApiService) {}

  ngOnInit(): void { this.context = combineLatest([this.route.paramMap, this.api.networkChanged$]).subscribe(([params]) => { this.roundId = params.get('roundId') ?? ''; this.load(); }); }
  ngOnDestroy(): void { this.context?.unsubscribe(); this.request?.unsubscribe(); this.round = null; }

  /** The smallest crowd that is sure, never the best case. */
  get crowd(): number { const least = this.round?.effective_anonymity_set_min; return Number.isSafeInteger(least) && least > 0 ? least : 0; }
  get coins(): number[] { return Array.from({ length: Math.min(MOST, this.crowd) }, (_, i) => i); }

  load(): void {
    this.request?.unsubscribe();
    this.round = null; this.loadError = null; this.off = false; this.loading = false;
    if (!this.roundId) { this.loadError = this.noRound; return; }
    const network = this.api.network, wanted = this.roundId;
    this.loading = true;
    this.request = this.api.getRound$(wanted).subscribe({
      next: (res) => {
        this.loading = false;
        if (!res || res.round_id !== wanted || res.network !== network) { this.loadError = $localize`:@@mempool.common.off:Not available right now.`; return; }
        this.round = res;
      },
      error: (err) => { this.loading = false; this.off = sourceOff(err); this.loadError = loadFailureMessage(classifyLoadFailure(err)); },
    });
  }
}
