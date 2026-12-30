import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of, combineLatest } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { ForkRaceRecord } from './block-propagation.models';
import { RelayPageComponent, branchFate, branchWord } from './relay-page';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-race-detail', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="Block race" i18n-heading="@@mempool.race.block-race" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="race">
        <div class="card">
            <span><b i18n="@@mempool.snapshot.block-n">Block {{ race.divergence_height | number }}</b> · {{ race.discovered_at_utc | date:'MMM d, y, HH:mm' }}</span>
            <span class="fork"><span class="cube" aria-hidden="true"></span>
              <svg viewBox="0 0 48 112" preserveAspectRatio="none" aria-hidden="true"><path d="M0 56C28 56 20 26 48 26" /><path d="M0 56C28 56 20 86 48 86" /></svg>
              <span class="sides"><span *ngFor="let b of race.branches"><b>{{ b.mined_by_pool || say.poolNotKnown }}</b><span class="state" [class.good]="fate(race, b) === 'good'" [class.bad]="fate(race, b) === 'bad'">{{ word(race, b) }}</span></span></span>
            </span>
        </div>
        <h2 i18n="@@mempool.race.both-blocks">Both blocks</h2>
        <ul><li *ngFor="let b of race.branches"><div class="card">
          <b>{{ b.mined_by_pool || say.poolNotKnown }}</b>
          <dl><dt i18n="@@mempool.race.first-seen">First seen</dt><dd>{{ b.first_observed_utc | date:'HH:mm:ss' }}</dd><dt i18n="@@mempool.follow.block">Block</dt><dd><a [routerLink]="['/block/' | relativeUrl, b.tip_block_hash]">{{ b.tip_block_hash }}</a></dd></dl>
        </div></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationRaceDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    poolNotKnown: $localize`:@@mempool.race.pool-not-known:Pool not known`,
  };
  race: ForkRaceRecord | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  readonly word = branchWord;
  readonly fate = branchFate;
  private request?: Subscription;
  constructor(private route: ActivatedRoute, private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(combineLatest([this.api.networkChanged$ ?? of(''), this.route.paramMap]), ([, params]) => this.api.getForkRace$(params.get('raceId') || ''), state => {
      this.race = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
