import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Injector, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Subscription, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { PageStateComponent } from '../page-state/page-state.component';

const ERA = 210_000, FIRST = 5_000_000_000n, YEARS = [2009, 2012, 2016, 2020, 2024];
/** The most coins that can ever exist: every reward of every era, rounded down as Bitcoin does. */
export const ALL_COINS = Array.from({ length: 33 }, (_, era) => (FIRST >> BigInt(era)) * BigInt(ERA)).reduce((a, b) => a + b, 0n);
export const rewardAt = (height: number): bigint => { const era = Math.floor(height / ERA); return era > 32 ? 0n : FIRST >> BigInt(era); };

/** The most coins made up to and including this block. Some miners took less than they could. */
export function coinsMade(height: number): bigint {
  if (!Number.isSafeInteger(height) || height < 0) { return 0n; }
  let made = 0n, left = height + 1;
  for (let era = 0; left > 0 && era < 33; era++) { const blocks = Math.min(ERA, left); made += (FIRST >> BigInt(era)) * BigInt(blocks); left -= blocks; }
  return made;
}
/** The next halving and roughly when, at ten minutes a block. */
export function nextHalving(height: number, now: number): { block: number; when: Date } {
  const block = (Math.floor(height / ERA) + 1) * ERA;
  return { block, when: new Date(now + (block - height) * 600_000) };
}
const btc = (sats: bigint): number => Number(sats) / 1e8;

/** How many bitcoins exist, worked out from Bitcoin's own rules and the newest block. */
@Component({
  selector: 'app-coins-made', standalone: true, imports: [CommonModule, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-state *ngIf="height === null" [loading]="!failed" [error]="failed && offWord" (retry)="ask()"></app-page-state>
    <section *ngIf="height !== null" class="made">
      <div class="ring">
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="86" /><circle class="part" cx="100" cy="100" r="86" pathLength="100" [attr.stroke-dasharray]="percent + ' 100'" transform="rotate(-90 100 100)" /><image href="/resources/universe/chains/bitcoin.svg" x="52" y="52" width="96" height="96" /></svg>
      </div>
      <div class="says">
        <p class="big" i18n="@@mempool.supply.million">{{ made / 1000000 | number:'1.2-2' }} million</p>
        <p i18n="@@mempool.supply.of21">of 21 million bitcoins are made. That is {{ percent | number:'1.0-1' }}%.</p>
        <p class="quiet" i18n="@@mempool.supply.lost">Lost coins still count.</p>
      </div>
    </section>
    <section *ngIf="height !== null" class="eras" aria-labelledby="eras-title">
      <h2 id="eras-title" i18n="@@mempool.supply.per-block">New bitcoins per block</h2>
      <ol><li *ngFor="let e of eras" [class.now]="e.now" [class.later]="e.later"><b>{{ e.reward }}</b><i [style.height.%]="e.reward * 2" aria-hidden="true"></i><span>{{ e.now ? nowWord : e.year }}</span></li></ol>
      <p i18n="@@mempool.supply.halves">Halves again around <b>{{ next.when | date:'MMMM y' }}</b>, at block {{ next.block | number }}.</p>
    </section>
  `,
  styles: [`
    .made, .eras { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 0 auto 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding: 24px 16px; }
    .made { align-items: center; display: flex; flex-wrap: wrap; gap: 24px 40px; justify-content: center; text-align: center; }
    .ring svg { display: block; width: 190px; }
    circle { fill: none; stroke: var(--u-surface-inset); stroke-width: 16; }
    .part { stroke: #f7931a; }
    p { margin: 0; }
    .says { display: grid; gap: 6px; max-width: 320px; }
    .big { font-size: clamp(1.8rem, 8vw, 2.7rem); font-weight: 700; line-height: 1.1; }
    .quiet { color: var(--u-text-secondary); }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; text-align: center; }
    .eras > p { text-align: center; }
    ol { display: grid; gap: 8px; grid-template-columns: repeat(6, minmax(0, 1fr)); list-style: none; margin: 16px 0; padding: 0; }
    li { align-items: center; display: flex; flex-direction: column; height: 220px; justify-content: flex-end; min-width: 0; text-align: center; }
    li b { font-size: clamp(.875rem, 3.8vw, 1.1rem); }
    li i { background: var(--u-border-strong); border-radius: 6px 6px 0 0; display: block; flex: 0 1 auto; min-height: 4px; width: min(100%, 64px); }
    li span { border-top: 1px solid var(--u-border-strong); padding-top: 6px; width: 100%; }
    .now i { background: #f7931a; }
    .now span { font-weight: 700; }
    .later i { background: transparent; border: 2px dashed var(--u-border-strong); border-bottom: 0; min-height: 6px; }
    @media (max-width: 479px) { ol { gap: 4px; } li b { font-size: .875rem; } }
    @media (max-width: 374px) { ol { grid-template-columns: repeat(5, minmax(0, 1fr)); } li:first-child { display: none; } li b { font-size: .8125rem; } }
  `],
})
export class CoinsMadeComponent implements OnInit, OnDestroy {
  height: number | null = null;
  /** Neither the live feed nor a plain question gave a block height. */
  failed = false;
  readonly nowWord = $localize`:@@mempool.room.t-now:Now`;
  readonly offWord = $localize`:@@mempool.common.off:Not available right now.`;
  made = 0;
  percent = 0;
  next = nextHalving(0, 0);
  eras: { reward: number; year: number; now: boolean; later: boolean }[] = [];
  private readonly state = inject(StateService);
  private readonly injector = inject(Injector);
  private readonly cd = inject(ChangeDetectorRef);
  private tip?: Subscription;
  private question?: Subscription;

  ngOnInit(): void {
    // Only real bitcoins. A test network's coins are worth nothing and need no picture.
    if ((this.state.network || this.state.env?.ROOT_NETWORK || 'mainnet') !== 'mainnet') { return; }
    this.injector.get(WebsocketService, null)?.want(['blocks']);
    this.tip = this.state.chainTip$?.subscribe((height) => { if (height > 0) { this.question?.unsubscribe(); this.draw(height, Date.now()); this.cd.markForCheck(); } });
    if (this.height === null) { this.ask(); }
  }
  /** The live feed can be slow or blocked. One small question to our node gives the same height. */
  ask(): void {
    this.failed = false;
    this.question?.unsubscribe();
    const http = this.injector.get(HttpClient, null);
    if (!http) { return; }
    const base = this.state.isBrowser ? '' : `${this.state.env.NGINX_PROTOCOL}://${this.state.env.NGINX_HOSTNAME}:${this.state.env.NGINX_PORT}`;
    this.question = http.get(base + '/api/blocks/tip/height', { responseType: 'text' }).pipe(timeout(15000)).subscribe({
      next: (text) => { const height = Number(text); if (/^\d{1,9}$/.test(text.trim()) && height > 0) { this.draw(Math.max(height, this.height ?? 0), Date.now()); } else { this.failed = true; } this.cd.markForCheck(); },
      error: () => { this.failed = true; this.cd.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.tip?.unsubscribe(); this.question?.unsubscribe(); }

  draw(height: number, now: number): void {
    const era = Math.floor(height / ERA), from = Math.max(0, era - 4);
    this.height = height;
    this.made = btc(coinsMade(height));
    this.percent = Number(coinsMade(height) * 10_000n / ALL_COINS) / 100;
    this.next = nextHalving(height, now);
    this.eras = Array.from({ length: 6 }, (_, i) => from + i).map((e) => ({ reward: btc(rewardAt(e * ERA)), year: YEARS[e] ?? (e === era + 1 ? this.next.when.getFullYear() : 2024 + (e - 4) * 4), now: e === era, later: e > era }));
  }
}
