import { UNKNOWN, blockspaceShare } from './blockspace-format';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { BlockspaceNavComponent } from './blockspace-nav.component';
import { BlockspaceApiService, BlockspaceCompositionPoint } from './blockspace.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-blockspace-composition',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, BlockspaceNavComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl past">
      <app-blockspace-nav heading="Blocks" i18n-heading="@@mempool.room.t-blocks" lede="What filled each block" i18n-lede="@@mempool.room.blocks-lede" active="blocks"></app-blockspace-nav>
      <app-page-state [loading]="loading" [error]="error" (retry)="ngOnInit()"></app-page-state>
      <p *ngIf="!loading && !error && !composition.length" class="none" role="status" i18n="@@mempool.room.no-blocks">No blocks yet.</p>
      <ng-container *ngIf="!loading && composition.length">
        <ul class="key" aria-label="Colours" i18n-aria-label="@@mempool.room.colours">
          <li class="pay" i18n="@@mempool.room.pay">Payments</li><li class="data" i18n="@@mempool.room.data">Data</li><li class="cons" i18n="@@mempool.room.merged">Merged coins</li><li *ngIf="hasLayer2" class="l2">Layer 2</li>
        </ul>
        <ol>
          <li *ngFor="let point of composition; trackBy: trackHeight">
            <a [routerLink]="('/block/' + point.block_height) | relativeUrl">
              <strong>{{ point.block_height | number }}</strong><span class="time">{{ point.timestamp_utc | date:'HH:mm' }}</span>
              <span class="fee"><small i18n="@@mempool.room.fees">Fees</small> {{ shortBtc(point.total_fee_sats) }}</span>
              <span class="mix" role="img" [attr.aria-label]="mixLabel(point)" [title]="mixLabel(point)">
                <i class="pay" [style.width]="pct(point.monetary_weight, point.total_weight)"></i>
                <i class="data" [style.width]="pct(point.arbitrary_data_weight, point.total_weight)"></i>
                <i class="cons" [style.width]="pct(point.consolidation_weight, point.total_weight)"></i>
                <i class="l2" [style.width]="pct(point.layer2_weight, point.total_weight)"></i>
              </span>
              <span class="most">{{ mostly(point) }}</span>
            </a>
          </li>
        </ol>
      </ng-container>
    </div>
  `,
  styles: [`
    .past { padding-block: var(--u-space-4) var(--u-space-6); }
    .none { font-size: 1.1rem; padding: 32px 0; text-align: center; }
    .key, ol { list-style: none; margin: 0; padding: 0; }
    .key { display: flex; flex-wrap: wrap; font-weight: 600; gap: 6px 20px; margin-bottom: 16px; }
    .key li { align-items: center; display: inline-flex; gap: 8px; }
    .key li::before { background: var(--tone); border-radius: 5px; content: ''; height: 18px; width: 18px; }
    .pay { --tone: var(--u-chart-1); }
    .data { --tone: var(--u-chart-3); }
    .cons { --tone: var(--u-chart-4); }
    .l2 { --tone: var(--u-chart-2); }
    ol { display: grid; gap: 10px; }
    a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 8px 14px; grid-template-columns: auto 1fr auto; padding: 12px 16px; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    a:focus-visible { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
    strong { font-size: 1.1rem; }
    .time, small, .most { color: var(--u-text-secondary); font-size: 1rem; }
    .fee { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .fee small { font-weight: 400; }
    .mix { background: var(--u-surface-inset); border-radius: 8px; display: flex; gap: 2px; grid-column: 1 / -1; height: 26px; overflow: hidden; }
    .mix i { background: var(--tone); display: block; height: 100%; }
    @media (max-width: 767px) { .time { grid-column: 2 / -1; text-align: right; } .most { grid-column: 1 / 3; } .fee { grid-column: 3; grid-row: 3; } }
    @media (min-width: 768px) {
      a { grid-template-columns: 100px 60px minmax(0, 1fr) 190px 170px; }
      .mix { grid-column: 3; grid-row: 1; }
      .most { grid-column: 4; grid-row: 1; }
      .fee { grid-column: 5; text-align: right; }
    }
  `],
})
export class BlockspaceCompositionComponent implements OnInit, OnDestroy {
  public composition: BlockspaceCompositionPoint[] = [];
  public loading = true;
  public error = '';

  private sub?: Subscription;

  constructor(
    private blockspaceApi: BlockspaceApiService,
    private cd: ChangeDetectorRef,
  ) {}

  readonly share = blockspaceShare;

  public get hasLayer2(): boolean {
    return this.composition.some(p => typeof p.layer2_weight === 'number' && p.layer2_weight > 0);
  }

  public trackHeight(_: number, p: BlockspaceCompositionPoint): number {
    return p.block_height;
  }

  public pct(part: unknown, total: unknown): string {
    return typeof part === 'number' && part > 0 && typeof total === 'number' && total > 0 ? Math.min(100, part / total * 100) + '%' : '0%';
  }

  /** The kind that took the most room, with its share. */
  public mostly(p: BlockspaceCompositionPoint): string {
    const parts: [string, number | null][] = [[$localize`:@@mempool.room.pay:Payments`, p.monetary_weight], [$localize`:@@mempool.room.data:Data`, p.arbitrary_data_weight], [$localize`:@@mempool.room.merged:Merged coins`, p.consolidation_weight], ['Layer 2', p.layer2_weight]];
    const known = parts.filter(([, weight]) => typeof weight === 'number' && weight > 0).sort((a, b) => b[1] - a[1])[0];
    const share = known ? this.share(known[1], p.total_weight) : UNKNOWN;
    return share === UNKNOWN ? UNKNOWN : share.replace(/\.\d%$/, '%') + ' ' + known[0];
  }

  public shortBtc(value: unknown): string {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? (value / 1e8).toFixed(4) + ' BTC' : UNKNOWN;
  }

  public mixLabel(p: BlockspaceCompositionPoint): string {
    const parts = [
      $localize`:@@mempool.room.pay:Payments` + ' ' + this.share(p.monetary_weight, p.total_weight),
      $localize`:@@mempool.room.data:Data` + ' ' + this.share(p.arbitrary_data_weight, p.total_weight),
      $localize`:@@mempool.room.merged:Merged coins` + ' ' + this.share(p.consolidation_weight, p.total_weight),
    ];
    if (typeof p.layer2_weight === 'number') {
      parts.push('Layer 2 ' + this.share(p.layer2_weight, p.total_weight));
    }
    return parts.join(', ');
  }

  public ngOnInit(): void {
    this.sub?.unsubscribe();
    this.sub = this.blockspaceApi.watch(() => this.blockspaceApi.getComposition(48)).subscribe(state => {
      this.composition = state.kind === 'ready' ? state.data : [];
      this.loading = state.kind === 'loading';
      this.error = state.kind === 'error' ? state.error : '';
      this.cd.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
