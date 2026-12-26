import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { DecentralizedMiningApiService, TemplateComparison } from './decentralized-mining.service';
import { MINING_STYLES, MiningHeadComponent, MiningPictureComponent, WAYS } from './mining-look';

@Component({
  selector: 'app-decentralized-mining-compare',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, MiningHeadComponent, MiningPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-mining-head heading="Compare"></app-mining-head>
      <section *ngIf="same !== null" class="panel">
        <h2>{{ same }}% the same payments</h2>
        <div class="bar" aria-hidden="true"><i [style.width.%]="same"></i></div>
        <p>A miner's block next to a pool's, block {{ comparison!.height | number }}</p>
      </section>
      <div class="ways">
        <section *ngFor="let w of ways" class="panel">
          <h2>{{ w.name }}</h2>
          <app-mining-picture [kind]="w.kind"></app-mining-picture>
          <dl class="lines"><dt>Picks the payments</dt><dd [class.good]="w.picks === 'You'">{{ w.picks }}</dd><dt>Pays you</dt><dd>{{ w.pays }}</dd><dt>Use it today?</dt><dd>{{ w.today }}</dd></dl>
          <a class="btn btn-outline-primary" [routerLink]="(w.kind === 'pool' ? '/mining' : '/mining/decentralized/' + w.kind) | relativeUrl">{{ w.kind === 'pool' ? 'See the pools' : 'Open' }}<span class="visually-hidden"> {{ w.name }}</span></a>
        </section>
      </div>
    </div>
  `,
  styles: [MINING_STYLES, `
    .ways { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); margin: 0 auto; max-width: 960px; }
    .ways .panel { margin: 0; width: 100%; }
    .btn { margin-top: auto; }
    .bar { background: var(--u-border-strong); border-radius: 8px; height: 26px; overflow: hidden; width: 100%; }
    .bar i { background: var(--u-brand); display: block; height: 100%; }
  `],
})
export class DecentralizedMiningCompareComponent implements OnInit, OnDestroy {
  readonly ways = WAYS;
  loading = true;
  error: string | null = null;
  comparison: TemplateComparison | null = null;
  private sub?: Subscription;

  constructor(
    private miningApi: DecentralizedMiningApiService,
    private cdr: ChangeDetectorRef
  ) {}

  get same(): number | null {
    const r = this.comparison?.similarity_ratio;
    return typeof r === 'number' && r >= 0 && r <= 1 ? Math.floor(r * 100) : null;
  }

  ngOnInit(): void {
    this.sub = this.miningApi.getTemplateComparison$().subscribe({
      next: (data) => {
        this.comparison = data;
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
