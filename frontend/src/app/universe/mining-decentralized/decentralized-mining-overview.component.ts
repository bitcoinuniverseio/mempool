import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { DecentralizedMiningApiService, PoolWeek } from './decentralized-mining.service';
import { MINING_STYLES, MiningHeadComponent, MiningPictureComponent } from './mining-look';

interface PoolPart { name: string; slug: string; blocks: number; share: number; }

@Component({
  selector: 'app-decentralized-mining-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, MiningHeadComponent, MiningPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-mining-head heading="Who decides what gets into a block?" i18n-heading="@@mempool.decide.who-decides-what-gets-into-a-block"></app-mining-head>
      <div class="two">
        <section class="panel"><app-mining-picture kind="pool"></app-mining-picture><h2 i18n="@@mempool.decide.mostly-the-pool">Mostly, the pool</h2></section>
        <section class="panel"><app-mining-picture kind="datum"></app-mining-picture><h2 i18n="@@mempool.decide.it-can-be-the-miner">It can be the miner</h2></section>
      </div>

      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <section *ngIf="top.length" class="panel">
        <h2>{{ found }}</h2>
        <div class="bar" aria-hidden="true"><i *ngFor="let p of top" [style.flex-grow]="p.blocks"></i><i class="rest" [style.flex-grow]="rest"></i></div>
        <ul class="rows">
          <li *ngFor="let p of top"><a [routerLink]="['/mining/pool' | relativeUrl, p.slug]"><img [src]="'/resources/mining-pools/' + p.slug + '.svg'" (error)="plain($event)" width="36" height="36" alt=""><span><b>{{ p.name }}</b><small i18n="@@mempool.stake-rules.n-blocks">{{ p.blocks | number }} blocks</small></span><span>{{ p.share }}%</span></a></li>
        </ul>
        <ng-container *ngIf="ocean">
          <h2 i18n="@@mempool.decide.miners-can-decide-here">Miners can decide here</h2>
          <ul class="rows"><li><a [routerLink]="['/mining/pool' | relativeUrl, ocean.slug]"><img src="/resources/universe/brands/ocean.png" width="36" height="36" alt=""><span><b>{{ ocean.name }}</b><small>{{ ocean.blocks | number }} {{ ocean.blocks === 1 ? 'block' : 'blocks' }}</small></span><span>{{ ocean.share }}%</span></a></li></ul>
        </ng-container>
      </section>
      <section *ngIf="error" class="panel" role="status"><p i18n="@@mempool.decide.we-could-not-load-this-week-s-bloc">We could not load this week's blocks.</p><button type="button" class="btn btn-outline-primary" (click)="load()" i18n="@@mempool.common.try-again">Try again</button></section>
      <p class="go"><a class="btn btn-primary" [routerLink]="'/mining/decentralized/compare' | relativeUrl" i18n="@@mempool.decide.see-all-the-ways">See all the ways</a></p>
    </div>
  `,
  styles: [MINING_STYLES, `
    .two { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); margin: 0 auto 16px; max-width: 960px; }
    .two .panel { margin: 0; width: 100%; }
    .bar { display: flex; gap: 3px; height: 30px; width: 100%; }
    .bar i { background: var(--u-brand); border-radius: 6px; flex-basis: 0; }
    .bar .rest { background: var(--u-border-strong); }
    img { border-radius: 8px; flex: none; object-fit: contain; }
    .go { text-align: center; }
  `],
})
export class DecentralizedMiningOverviewComponent implements OnInit, OnDestroy {
  get found(): string { return this.top.length === 1 ? $localize`:@@mempool.decide.found-one:1 pool found ${this.together}:n:% of blocks this week` : $localize`:@@mempool.decide.found:${this.top.length}:count: pools found ${this.together}:n:% of blocks this week`; }
  loading = true;
  error: string | null = null;
  top: PoolPart[] = [];
  ocean: PoolPart | null = null;
  together = 0;
  rest = 0;
  private sub?: Subscription;

  constructor(
    private miningApi: DecentralizedMiningApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.miningApi.getPoolWeek$().subscribe({
      next: week => { this.read(week); this.loading = false; this.cdr.markForCheck(); },
      error: () => { this.error = $localize`:@@mempool.common.off:Not available right now.`; this.loading = false; this.cdr.markForCheck(); },
    });
  }

  /** Blocks whose finder is not known count in the total, but are never called a pool. */
  private read(week: PoolWeek): void {
    const total = week?.blockCount;
    this.top = []; this.ocean = null;
    if (!(total > 0) || !Array.isArray(week.pools)) { return; }
    const part = (p: PoolWeek['pools'][number]): PoolPart => ({ name: p.name, slug: p.slug, blocks: p.blockCount, share: Math.round(p.blockCount / total * 100) });
    const known = week.pools.filter(p => p.slug !== 'unknown' && p.blockCount > 0).sort((a, b) => b.blockCount - a.blockCount);
    this.top = known.slice(0, 3).map(part);
    const found = this.top.reduce((sum, p) => sum + p.blocks, 0);
    this.together = Math.round(found / total * 100);
    this.rest = total - found;
    const ocean = known.find(p => p.slug === 'ocean');
    this.ocean = ocean && !this.top.some(p => p.slug === 'ocean') ? part(ocean) : null;
  }

  plain(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/default.svg')) { img.src = '/resources/mining-pools/default.svg'; }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
