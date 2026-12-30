import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { sourceOff } from '@app/universe/page-state/source-off';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { DecentralizedMiningApiService, MiningShare } from './decentralized-mining.service';
import { MINING_STYLES, MiningHeadComponent, MiningPictureComponent, Way, shareSays, wayOf } from './mining-look';

@Component({
  selector: 'app-decentralized-mining-share-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, MiningHeadComponent, MiningPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-mining-head heading="A miner's work" i18n-heading="@@mempool.share.a-miner-s-work"></app-mining-head>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <section *ngIf="!loading && !share" class="panel">
        <app-mining-picture kind="datum"></app-mining-picture>
        <h2>{{ error }}</h2>
        <a class="btn btn-primary" [routerLink]="'/mining/decentralized' | relativeUrl" i18n="@@mempool.share.who-decides-what-gets-in">Who decides what gets in?</a>
      </section>
      <section *ngIf="!loading && share" class="panel">
        <app-mining-picture *ngIf="way" [kind]="way.kind"></app-mining-picture>
        <h2 [ngClass]="says(share).look">{{ says(share).text }}</h2>
        <dl class="lines"><ng-container *ngIf="way"><dt i18n="@@mempool.share.made-with">Made with</dt><dd>{{ way.name }}</dd></ng-container><dt i18n="@@mempool.share.number">Number</dt><dd>{{ share.height | number }}</dd><dt i18n="@@mempool.share.when">When</dt><dd>{{ share.mined_at | date:'MMM d, y, h:mm a' }}</dd></dl>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.share.work">Work</dt><dd>{{ share.share_id }}</dd><dt i18n="@@mempool.share.difficulty">Difficulty</dt><dd>{{ share.difficulty | number }}</dd><dt i18n="@@mempool.share.pays-to">Pays to</dt><dd>{{ share.miner_payout_script }}</dd><ng-container *ngIf="share.parent_share_ids?.length"><dt i18n="@@mempool.share.builds-on">Builds on</dt><dd *ngFor="let p of share.parent_share_ids">{{ p }}</dd></ng-container></dl></details>
      </section>
    </div>
  `,
  styles: [MINING_STYLES, `
    details { width: 100%; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
    .keys { margin: 8px 0 0; text-align: left; }
    .keys dt { color: var(--u-text-secondary); font-weight: 400; }
    .keys dd { margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
})
export class DecentralizedMiningShareDetailComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  share: MiningShare | null = null;
  readonly says = shareSays;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private miningApi: DecentralizedMiningApiService,
    private cdr: ChangeDetectorRef
  ) {}

  get way(): Way | undefined { return wayOf(this.share?.protocol_id); }

  ngOnInit(): void {
    this.sub = this.miningApi.getShareById$(this.route.snapshot.paramMap.get('shareId') ?? '').subscribe({
      next: (data) => {
        this.share = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = err?.status === 404 ? $localize`:@@mempool.share.we-do-not-know-this-work:We do not know this work` : sourceOff(err) ? $localize`:@@mempool.share.we-cannot-read-this-yet:We cannot read this yet` : $localize`:@@mempool.share.we-could-not-load-this-try-again:We could not load this. Try again.`;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
