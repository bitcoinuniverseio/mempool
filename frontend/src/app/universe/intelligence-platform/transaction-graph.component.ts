import { Component, ElementRef, HostListener, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, distinctUntilChanged, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { checkedGraph, checkedPath, normalizedEntity } from './graph-evidence';
import { IntelligenceApiService } from './intelligence-api.service';
import { GraphBox, GraphDrawing, drawGraph, shortBtc } from './graph-layout';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { atomicToDisplay } from '../portfolio/shared/exact';

/** Satoshi to Hal Finney, 12 January 2009. */
const FIRST_PAYMENT = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';

@Component({
  selector: 'app-transaction-graph',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl money" #host>
      <h1 i18n="@@mempool.follow.title">Follow the money</h1>

      <form class="card" (ngSubmit)="runQuery()">
        <label class="big" for="rootEntity" i18n="@@mempool.follow.what">Transaction or address</label>
        <div class="ask">
          <input id="rootEntity" name="rootEntity" type="text" autocomplete="off" spellcheck="false" maxlength="120" placeholder="Transaction ID or address" i18n-placeholder="@@mempool.follow.hint" [(ngModel)]="rootEntity" (ngModelChange)="edited()" />
          <button type="submit" class="btn btn-primary" [disabled]="loading || !rootEntity.trim()">{{ loading ? say.following : say.follow }}</button>
        </div>
        <button type="button" class="btn btn-outline-secondary example" *ngIf="!rootEntity && onBitcoin" (click)="example()"><img src="/resources/universe/chains/bitcoin.svg" width="28" height="28" alt=""><span i18n="@@mempool.follow.first">See Bitcoin's first payment</span></button>
        <details>
          <summary i18n="@@mempool.follow.options">Options</summary>
          <div class="options">
            <label for="directionSelect"><span i18n="@@mempool.follow.show">Show</span><select id="directionSelect" name="direction" [(ngModel)]="direction" (ngModelChange)="edited()"><option value="both" i18n="@@mempool.follow.both">Both ways</option><option value="upstream" i18n="@@mempool.follow.up">Where it came from</option><option value="downstream" i18n="@@mempool.follow.down">Where it went</option></select></label>
            <label for="hopsSelect"><span i18n="@@mempool.follow.steps">Steps</span><select id="hopsSelect" name="hops" [(ngModel)]="hops" (ngModelChange)="edited()"><option [ngValue]="1">1</option><option [ngValue]="2">2</option><option [ngValue]="3">3</option></select></label>
          </div>
        </details>
      </form>

      <div class="card notice" *ngIf="queryError" role="alert"><p>{{ queryError }}</p><button type="button" class="btn btn-outline-secondary" (click)="runQuery()" i18n="@@mempool.common.retry">Retry</button></div>
      <div class="card wait" *ngIf="loading" role="status"><i></i><i></i><i></i><span class="visually-hidden" i18n="@@mempool.follow.following-coins">Following the coins</span></div>

      <section class="card" *ngIf="activeResult && drawing as map" aria-label="Where the coins came from and went" i18n-aria-label="@@mempool.follow.flow">
        <div class="sides" *ngIf="!map.vertical"><span>{{ hasBefore ? say.from : '' }}</span><span>{{ hasAfter ? say.to : '' }}</span></div>
        <p class="side" *ngIf="map.vertical && hasBefore" i18n="@@mempool.follow.from">Came from</p>
        <div class="scroll" #scroller role="region" aria-label="Map of payments" i18n-aria-label="@@mempool.follow.map" tabindex="0">
          <div class="map" [style.width.px]="map.width" [style.height.px]="map.height">
            <svg [attr.viewBox]="'0 0 ' + map.width + ' ' + map.height" [attr.width]="map.width" [attr.height]="map.height" aria-hidden="true">
              <path *ngFor="let line of map.lines" [attr.d]="line.path" [attr.stroke-width]="line.width" [class.before]="line.before" />
            </svg>
            <button type="button" class="box" *ngFor="let box of map.boxes; trackBy: byId" [class.root]="box.id === activeResult.root_entity" [class.before]="box.level < 0" [class.chosen]="chosen?.id === box.id"
              [style.left.px]="box.x" [style.top.px]="box.y" [style.width.px]="map.boxWidth" [style.height.px]="map.boxHeight" [attr.aria-label]="describe(box)" [attr.aria-pressed]="chosen?.id === box.id" (click)="choose(box)">
              <strong>{{ box.id === activeResult.root_entity ? (box.kind === 'address' ? say.address : say.payment) : short(box.moved) + (map.vertical ? '' : ' BTC') }}</strong>
              <span>{{ box.kind === 'more' ? box.count + ' ' + say.more : trim(box.id, map.vertical) }}</span>
            </button>
          </div>
        </div>
        <p class="side" *ngIf="map.vertical && hasAfter" i18n="@@mempool.follow.to">Went to</p>

        <div class="picked" *ngIf="chosen as box" aria-live="polite">
          <ng-container *ngIf="box.kind !== 'more'; else others">
            <p class="amount" *ngIf="box.level !== 0">{{ exact(box.moved) }} BTC</p>
            <code>{{ box.id }}</code>
            <p class="soft">{{ box.block !== null ? say.block + ' ' + (box.block | number) : box.status === 'mempool' ? say.waiting : box.kind === 'address' ? say.address : say.noBlock }}</p>
            <div class="go">
              <a class="btn btn-outline-secondary" [routerLink]="[(box.kind === 'address' ? '/address' : '/tx') | relativeUrl, box.id]" i18n="@@mempool.follow.open">Open</a>
              <button type="button" class="btn btn-primary" *ngIf="box.id !== activeResult.root_entity" (click)="follow(box.id)" i18n="@@mempool.follow.this">Follow this</button>
            </div>
          </ng-container>
          <ng-template #others><p i18n="@@mempool.follow.smaller">{{ box.count | number }} smaller ones, {{ exact(box.moved) }} BTC together. They are listed in Details.</p></ng-template>
        </div>
        <p class="soft foot">{{ map.vertical ? say.inBtc + ' ' : '' }}{{ say.tap }}</p>
        <p *ngIf="activeResult.truncated" role="status" i18n="@@mempool.follow.part">Showing part of the results.</p>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <ul class="all"><li *ngFor="let node of activeResult.nodes"><code>{{ node.id }}</code><span>{{ node.value_sats === null ? say.unknown : (node.value_sats | number) + ' sats' }}</span></li></ul>
        </details>
      </section>

      <details class="card" [open]="!!pathResult || !!pathError">
        <summary i18n="@@mempool.follow.two">Are two payments linked?</summary>
        <form class="options" (ngSubmit)="findPath()">
          <label for="graph-path-from"><span i18n="@@mempool.follow.tx-from">From transaction</span><input id="graph-path-from" name="pathFrom" autocomplete="off" spellcheck="false" maxlength="64" [(ngModel)]="pathFrom" (ngModelChange)="pathEdited()" /></label>
          <label for="graph-path-to"><span i18n="@@mempool.follow.tx-to">To transaction</span><input id="graph-path-to" name="pathTo" autocomplete="off" spellcheck="false" maxlength="64" [(ngModel)]="pathTo" (ngModelChange)="pathEdited()" /></label>
          <button type="submit" class="btn btn-primary" [disabled]="pathLoading || !pathFrom.trim() || !pathTo.trim()">{{ pathLoading ? say.looking : say.find }}</button>
        </form>
        <p *ngIf="pathError" class="mt-3" role="alert">{{ pathError }}</p>
        <div *ngIf="pathResult" class="chain" role="status">
          <h2>{{ pathResult.path_found ? say.linked : say.notLinked }}</h2>
          <p *ngIf="pathResult.search_exhausted" i18n="@@mempool.follow.early">Search stopped early.</p>
          <ol *ngIf="pathResult.path_found"><li *ngFor="let id of pathResult.node_sequence; let i = index"><code>{{ id }}</code><span *ngIf="pathResult.edge_sequence[i] as edge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M6 14l6 6 6-6" /></svg>{{ exact(edge.value_sats) }} BTC</span></li></ol>
          <p *ngIf="pathResult.path_found" i18n="@@mempool.follow.up-to">Up to {{ pathResult.value_upper_bound_sats === null ? say.unknown : (pathResult.value_upper_bound_sats | number) + ' sats' }} moved.</p>
          <p class="soft" *ngIf="pathResult.path_found" i18n="@@mempool.follow.mixed">Mixed coins cannot be told apart, so the exact amount is unknown.</p>
        </div>
      </details>
    </div>
  `,
  styles: [`
    .money { max-width: 1140px; padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin-bottom: 1.5rem; }
    h2 { font-size: 1.25rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .soft { color: var(--u-text-secondary); }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; }
    .big { display: block; font-size: 1.125rem; font-weight: 600; margin-bottom: 8px; }
    .ask { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .ask input { flex: 100 1 16rem; }
    .ask .btn { flex: 1 1 10rem; }
    input, select { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; min-width: 0; padding: 8px 12px; width: 100%; }
    input::placeholder { color: var(--u-text-muted); opacity: 1; }
    .example { gap: 10px; margin-top: 0.75rem; }
    summary { align-items: center; cursor: pointer; display: inline-flex; min-height: 44px; text-decoration: underline; }
    .options { align-items: end; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
    .options label { display: flex; flex-direction: column; gap: 4px; margin: 0; min-width: 0; }
    .notice { align-items: center; display: flex; flex-wrap: wrap; gap: 1rem; justify-content: space-between; }
    .wait { align-items: center; display: flex; gap: 2.5rem; justify-content: center; min-height: 180px; }
    .wait i { animation: glow 1.2s ease-in-out infinite alternate; background: var(--u-brand-subtle); border: 2px solid var(--u-brand); border-radius: var(--u-radius-md); height: 48px; width: 64px; }
    .wait i:nth-child(2) { animation-delay: 0.3s; } .wait i:nth-child(3) { animation-delay: 0.6s; }
    @keyframes glow { from { opacity: 0.25; } }
    @media (prefers-reduced-motion: reduce) { .wait i { animation: none; } }
    .sides { display: flex; font-size: 1.125rem; font-weight: 600; justify-content: space-between; margin-bottom: 0.75rem; }
    .side { font-weight: 600; margin: 0.25rem 0 0.75rem; text-align: center; }
    .scroll { overflow-x: auto; padding: 8px 4px; }
    .map { margin: 0 auto; position: relative; }
    .map svg { inset: 0; position: absolute; }
    .map path { fill: none; opacity: 0.45; stroke: var(--u-chart-1); stroke-linecap: butt; }
    .map path.before { stroke: var(--u-chart-2); }
    .box { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-chart-1); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; flex-direction: column; justify-content: center; line-height: 1.3; padding: 4px; position: absolute; }
    .box.before { border-color: var(--u-chart-2); }
    .box.root { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
    .box span { color: var(--u-text-secondary); font-size: 0.875rem; }
    .box.root span { color: inherit; }
    .box.chosen { box-shadow: 0 0 0 3px var(--u-surface-raised), 0 0 0 6px var(--u-text-primary); z-index: 1; }
    .box:focus-visible, .scroll:focus-visible, .btn:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .picked { background: var(--u-surface-inset); border-radius: var(--u-radius-md); margin-top: 1rem; padding: 1rem; }
    .amount { font-size: 1.5rem; font-weight: 700; }
    code { color: inherit; font-size: 0.9375rem; overflow-wrap: anywhere; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .go .btn { flex: 1 1 8rem; max-width: 16rem; }
    .foot { margin-top: 1rem; }
    ul, ol { list-style: none; margin: 0; padding: 0; }
    .all li { border-top: 1px solid var(--u-border-strong); display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: space-between; padding: 8px 0; }
    .chain { margin-top: 1.25rem; }
    .chain ol { margin: 0.75rem 0; }
    .chain li > code { border: 2px solid var(--u-brand); border-radius: var(--u-radius-md); display: block; padding: 10px 12px; }
    .chain li > span { align-items: center; display: flex; font-weight: 600; gap: 8px; justify-content: center; padding: 8px; }
    .chain svg { fill: none; height: 24px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; width: 24px; }
  `],
})
export class TransactionGraphComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    following: $localize`:@@mempool.follow.following:Following…`,
    follow: $localize`:@@mempool.follow.go:Follow`,
    from: $localize`:@@mempool.follow.from:Came from`,
    to: $localize`:@@mempool.follow.to:Went to`,
    address: $localize`:@@mempool.follow.address:Address`,
    payment: $localize`:@@mempool.follow.payment:Payment`,
    more: $localize`:@@mempool.follow.more:more`,
    block: $localize`:@@mempool.follow.block:Block`,
    waiting: $localize`:@@mempool.follow.waiting:Waiting for a block`,
    noBlock: $localize`:@@mempool.follow.no-block:Block unknown`,
    inBtc: $localize`:@@mempool.follow.in-btc:Amounts in BTC.`,
    tap: $localize`:@@mempool.follow.tap:Tap one to go on. Links do not show who owns coins.`,
    looking: $localize`:@@mempool.follow.looking:Looking…`,
    find: $localize`:@@mempool.follow.find:Find link`,
    linked: $localize`:@@mempool.follow.linked:They are linked`,
    notLinked: $localize`:@@mempool.follow.not-linked:No link found`,
    unknown: $localize`:@@mempool.common.unknown:Unknown`,
  };
  rootEntity = '';
  hops = 2;
  direction = 'both';
  loading = false;
  queryError: string | null = null;
  activeResult: any = null;
  drawing: GraphDrawing | null = null;
  chosen: GraphBox | null = null;
  readonly short = shortBtc;
  @ViewChild('host') private host?: ElementRef<HTMLElement>;
  @ViewChild('scroller') private scroller?: ElementRef<HTMLElement>;

  private sub?: Subscription;
  private networkSubscription?: Subscription;
  private pathSubscription?: Subscription;
  pathFrom = '';
  pathTo = '';
  pathLoading = false;
  pathError: string | null = null;
  pathResult: any = null;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    private network: StateService
  ) {}

  ngOnInit(): void {
    this.networkSubscription = this.network.networkChanged$.pipe(startWith(this.network.network), distinctUntilChanged()).subscribe(() => {this.edited();this.pathEdited();});
  }

  runQuery(): void {
    this.edited();
    if (!this.rootEntity.trim()) return;
    const root = normalizedEntity(this.rootEntity);
    const hops = this.hops, direction = this.direction, network = this.network.network || this.network.env?.ROOT_NETWORK || 'mainnet';
    if (!root || !Number.isInteger(hops) || hops < 1 || hops > 3 || !['upstream','downstream','both'].includes(direction)) {this.queryError = $localize`:@@mempool.follow.bad:Enter a valid transaction ID or address.`;return;}
    this.loading = true;
    this.queryError = null;
    this.cdr.markForCheck();

    this.sub?.unsubscribe();
    this.sub = this.api.queryGraph$(root, hops, direction).subscribe({
      next: (res) => {
        try {this.activeResult = checkedGraph(res, root, network, hops, direction);this.draw();}
        catch {this.queryError = $localize`:@@mempool.common.off:Not available right now.`;}
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.queryError = $localize`:@@mempool.common.off:Not available right now.`;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  edited(): void {
    this.sub?.unsubscribe();this.sub = undefined;this.loading = false;this.queryError = null;this.activeResult = null;this.drawing = null;this.chosen = null;this.cdr.markForCheck();
  }

  get onBitcoin(): boolean { return (this.network.network || this.network.env?.ROOT_NETWORK || 'mainnet') === 'mainnet'; }
  get hasBefore(): boolean { return !!this.drawing?.boxes.some(box => box.level < 0); }
  get hasAfter(): boolean { return !!this.drawing?.boxes.some(box => box.level > 0); }
  byId(_: number, box: GraphBox): string { return box.id; }
  exact(sats: number): string { return atomicToDisplay(String(sats), 8); }
  trim(id: string, tight: boolean): string { return tight ? id.slice(0, 4) + '…' + id.slice(-3) : id.slice(0, 6) + '…' + id.slice(-6); }

  describe(box: GraphBox): string {
    if (box.id === this.activeResult?.root_entity) { return $localize`:@@mempool.follow.start:Start` + ': ' + box.id; }
    const way = box.level < 0 ? this.say.from : this.say.to;
    const kind = box.kind === 'address' ? this.say.address : this.say.payment;
    return `${way}: ${box.kind === 'more' ? box.count + ' ' + this.say.more : kind + ' ' + box.id.slice(0, 10)}, ${this.exact(box.moved)} BTC`;
  }
  choose(box: GraphBox): void { this.chosen = this.chosen?.id === box.id ? null : box; }
  follow(id: string): void { this.rootEntity = id; this.runQuery(); }
  example(): void { this.follow(FIRST_PAYMENT); }

  /** Fits the page: down on a phone, across on a wide screen. */
  private draw(): void {
    const width = this.host?.nativeElement.clientWidth || 1100;
    const map = this.drawing = drawGraph(this.activeResult, width - 80);
    const start = map.boxes.find(box => box.id === this.activeResult.root_entity);
    if (start && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const view = this.scroller?.nativeElement;
        if (view) { view.scrollLeft = start.x + map.boxWidth / 2 - view.clientWidth / 2; }
      });
    }
  }
  @HostListener('window:resize') onResize(): void {
    if (this.activeResult) { this.draw(); this.cdr.markForCheck(); }
  }
  pathEdited(): void {
    this.pathSubscription?.unsubscribe();this.pathSubscription = undefined;this.pathLoading = false;this.pathError = null;this.pathResult = null;this.cdr.markForCheck();
  }
  findPath(): void {
    this.pathEdited();
    const from = this.pathFrom.trim().toLowerCase(), to = this.pathTo.trim().toLowerCase(), network = this.network.network || this.network.env?.ROOT_NETWORK || 'mainnet';
    if (!/^[0-9a-f]{64}$/.test(from) || !/^[0-9a-f]{64}$/.test(to)) {this.pathError = $localize`:@@mempool.follow.bad-two:Enter two valid transaction IDs.`;return;}
    this.pathLoading = true;
    this.pathSubscription = this.api.findShortestPath$(from, to).subscribe({
      next: result => {
        this.pathLoading = false;
        try {this.pathResult = checkedPath(result, from, to, network);}
        catch {this.pathError = $localize`:@@mempool.common.off:Not available right now.`;}
        this.cdr.markForCheck();
      },
      error: () => {this.pathLoading = false;this.pathError = $localize`:@@mempool.common.off:Not available right now.`;this.cdr.markForCheck();},
    });
  }
  ngOnDestroy(): void {this.edited();this.pathEdited();this.networkSubscription?.unsubscribe();}
}
