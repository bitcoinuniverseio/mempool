import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SwapHeadComponent } from './swap-look';
import { simulateSwapRollback } from './swaps-simulation';

/** A new Bitcoin block takes ten minutes on average. */
const MINUTES_PER_BLOCK = 10;

/** How long a number of blocks takes, in words. Never more exact than it can be. */
export function waitFor(blocks: number): string {
  const minutes = blocks * MINUTES_PER_BLOCK, say = (count: number, unit: string) => `About ${count} ${unit}${count === 1 ? '' : 's'}`;
  if (minutes < 60) { return say(minutes, 'minute'); }
  if (minutes < 48 * 60) { return say(Math.round(minutes / 60), 'hour'); }
  return say(Math.round(minutes / 1440), 'day');
}

@Component({
  selector: 'app-swaps-simulate',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule, SwapHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl refund">
      <app-swap-head heading="When can I get my refund?" i18n-heading="@@mempool.swap.m-title"></app-swap-head>

      <section class="card">
        <label for="sim-timeout" i18n="@@mempool.swap.m-block">Refund block</label>
        <input id="sim-timeout" type="text" inputmode="numeric" autocomplete="off" aria-describedby="sim-where" [ngModel]="timeoutText" (ngModelChange)="timeoutText = $event; type()">
        <p id="sim-where" i18n="@@mempool.swap.m-where">In your swap app: "refund", "timeout" or "expires at".</p>
        <details [open]="paidOpen" (toggle)="paidOpen = $any($event.target).open">
          <summary i18n="@@mempool.swap.m-add">Add the block you paid in</summary>
          <label for="sim-lockup" i18n="@@mempool.swap.m-paid-in">Block you paid in</label>
          <input id="sim-lockup" type="text" inputmode="numeric" autocomplete="off" [ngModel]="paidText" (ngModelChange)="paidText = $event; type()">
        </details>
        <span *ngIf="sample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        <div class="go">
          <button type="button" class="btn btn-outline-secondary" *ngIf="!timeoutText && !paidText" [disabled]="tip < 1" (click)="example()" i18n="@@mempool.swap.example">Try an example</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="timeoutText || paidText" (click)="clear()" i18n="@@mempool.common.clear">Clear</button>
        </div>
      </section>

      <section class="card" *ngIf="offline && tip < 1" role="status"><h2 i18n="@@mempool.swap.m-off">Could not read the newest block</h2><div class="go"><button type="button" class="btn btn-outline-secondary" (click)="readTip()" i18n="@@mempool.common.retry">Retry</button></div></section>
      <p class="card" *ngIf="error" role="alert">{{ error }}</p>

      <section class="card" *ngIf="result as now">
        <div class="verdict" [class.yes]="now.refundHeightSatisfied" aria-live="polite">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="now.refundHeightSatisfied ? 'm7.500 12.500 3 3 6-7' : 'M12 6.500V12l3.500 2'" /></svg>
          <div><h2>{{ now.refundHeightSatisfied ? say.ready : wait(now.blocksUntilRefund) }}</h2>
          <p>{{ now.refundHeightSatisfied ? say.take : say.toGo(now.blocksUntilRefund) }}</p></div>
        </div>

        <div class="line" aria-hidden="true">
          <i class="done" [style.width.%]="donePart"></i><i class="lost" [style.left.%]="donePart" [style.width.%]="lostPart"></i>
          <img [style.left.%]="donePart" src="/resources/universe/chains/bitcoin.svg" width="36" height="36" alt="">
        </div>
        <dl>
          <div *ngIf="paid"><dt i18n="@@mempool.swap.m-you">You paid</dt><dd>{{ paid | number }}</dd></div>
          <div><dt>{{ depth ? say.backTo : say.now }}</dt><dd>{{ now.ancestorHeight | number }}</dd></div>
          <div><dt i18n="@@mempool.swap.t-refund">Refund</dt><dd>{{ timeout | number }}</dd></div>
        </dl>
        <div class="go" *ngIf="now.refundHeightSatisfied && !depth"><a class="btn btn-primary" [routerLink]="'/swaps/recover' | relativeUrl" i18n="@@mempool.swap.make">Make my refund</a></div>

        <details class="undo" [open]="undoOpen" (toggle)="undoOpen = $any($event.target).open">
          <summary i18n="@@mempool.swap.m-what">What if new blocks are undone?</summary>
          <label for="sim-depth" i18n="@@mempool.swap.m-blocks">Blocks undone</label>
          <input id="sim-depth" type="range" min="0" [max]="maxDepth" step="1" [ngModel]="depth" (ngModelChange)="depth = +$event; work()" [attr.aria-valuetext]="say.undone(depth)">
          <p aria-live="polite"><strong>{{ depth ? say.undone(depth) : say.noneUndone }}</strong><span *ngIf="depth && paid">{{ now.lockupDisplaced ? say.again : say.stays }}</span><span *ngIf="depth && !paid" i18n="@@mempool.swap.m-later">The refund comes later.</span></p>
        </details>
      </section>
    </div>
  `,
  styles: [`
    .refund { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    h2 { font-size: 1.5rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    label { display: block; font-weight: 600; margin: 0 0 4px; }
    input[type=text] { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; font-size: 1.25rem; min-height: 48px; padding: 8px 12px; width: 100%; }
    #sim-where { color: var(--u-text-secondary); margin-top: 6px; }
    summary { align-items: center; cursor: pointer; display: inline-flex; min-height: 44px; text-decoration: underline; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .btn:focus-visible, a:focus-visible, input:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { fill: none; flex: none; height: 56px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 56px; }
    .verdict.yes svg { stroke: var(--u-state-proven); }
    .line { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: 999px; height: 20px; margin: 1.75rem 18px 1rem; position: relative; }
    .line i { bottom: 0; position: absolute; top: 0; transition: width 150ms, left 150ms; }
    .line .done { background: var(--u-brand); border-radius: 999px 0 0 999px; left: 0; }
    .line .lost { background: repeating-linear-gradient(45deg, var(--u-brand) 0 3px, transparent 3px 8px); }
    .line img { border-radius: 50%; box-shadow: 0 0 0 3px var(--u-surface-raised); margin-left: -18px; position: absolute; top: -9px; transition: left 150ms; }
    dl { display: flex; justify-content: space-between; margin: 0; }
    dl div { text-align: center; }
    dl div:first-child { text-align: left; }
    dl div:last-child { text-align: right; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-weight: 600; margin: 0; }
    .undo { border-top: 1px solid var(--u-border-strong); margin-top: 1.25rem; padding-top: 0.5rem; }
    .undo input { accent-color: var(--u-brand); display: block; height: 44px; margin: 0; width: 100%; }
    .undo p { display: flex; flex-wrap: wrap; gap: 0 0.75rem; }
    @media (prefers-reduced-motion: reduce) { .line i, .line img { transition: none; } }
  `],
})
export class SwapsSimulateComponent implements OnInit, OnDestroy {
  tip = -1; offline = false; depth = 0; error = ''; sample = false; paidOpen = false; undoOpen = false;
  timeoutText = ''; paidText = '';
  timeout: number | null = null; paid: number | null = null;
  result: ReturnType<typeof simulateSwapRollback> | null = null;
  donePart = 0; lostPart = 0;
  readonly wait = waitFor;
  /** Words the template chooses between. */
  readonly say = {
    ready: $localize`:@@mempool.swap.m-ready:Ready now`,
    take: $localize`:@@mempool.swap.m-take:If the swap did not finish, take your money back.`,
    backTo: $localize`:@@mempool.swap.m-back-to:Back to`,
    now: $localize`:@@mempool.swap.m-now:Now`,
    noneUndone: $localize`:@@mempool.swap.m-none:None undone`,
    again: $localize`:@@mempool.swap.m-again:Your payment must confirm again.`,
    stays: $localize`:@@mempool.swap.m-stays:Your payment stays confirmed.`,
    toGo: (n: number): string => n === 1 ? $localize`:@@mempool.swap.m-go-one:1 block to go` : $localize`:@@mempool.swap.m-go:${n.toLocaleString('en-US')}:blocks: blocks to go`,
    undone: (n: number): string => n === 1 ? $localize`:@@mempool.swap.m-undone-one:1 block undone` : $localize`:@@mempool.swap.m-undone:${n}:blocks: blocks undone`,
  };
  private request?: Subscription;
  private readonly subscriptions = new Subscription();

  constructor(private http: HttpClient, private state: StateService, private cdr: ChangeDetectorRef) {}

  get maxDepth(): number { return Math.min(12, Math.max(0, this.tip)); }

  ngOnInit(): void {
    this.subscriptions.add(this.state.chainTip$.subscribe(height => this.seen(height)));
    this.subscriptions.add(this.state.networkChanged$.subscribe(() => { this.tip = -1; this.clear(); this.readTip(); }));
    this.readTip();
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.subscriptions.unsubscribe(); }

  readTip(): void {
    this.request?.unsubscribe();
    this.offline = false;
    const network = this.state.network, prefix = network && network !== this.state.env.ROOT_NETWORK ? '/' + network : '';
    this.request = this.http.get(prefix + '/api/blocks/tip/height', { responseType: 'text' }).subscribe({
      next: text => { if (/^\d+$/.test(text.trim())) { this.seen(Number(text)); } else { this.offline = true; } this.cdr.markForCheck(); },
      error: () => { this.offline = true; this.cdr.markForCheck(); },
    });
  }

  /** Blocks arrive while the page is open; the wait gets shorter by itself. */
  private seen(height: number): void {
    if (height <= this.tip) { return; }
    this.tip = height;
    this.work();
    this.cdr.markForCheck();
  }

  type(): void { this.sample = false; this.depth = 0; this.work(); }
  clear(): void { this.timeoutText = this.paidText = ''; this.paidOpen = false; this.type(); }
  example(): void { this.timeoutText = String(this.tip + 84); this.paidText = String(this.tip - 59); this.type(); this.sample = true; }

  work(): void {
    this.result = null; this.error = '';
    this.timeout = this.block(this.timeoutText); this.paid = this.block(this.paidText);
    if (this.tip < 1 || !this.timeoutText.trim()) { return; }
    if (this.timeout === null || (this.paidText.trim() && this.paid === null)) { this.error = $localize`:@@mempool.swap.m-type:Type a block number, like ${this.tip}:block:.`; return; }
    if (this.paid !== null && this.paid > this.tip) { this.error = $localize`:@@mempool.swap.m-future:The block you paid in has not happened yet.`; return; }
    if (this.paid !== null && this.paid >= this.timeout) { this.error = $localize`:@@mempool.swap.m-order:The refund block comes after the block you paid in.`; return; }
    this.depth = Math.min(this.depth, this.maxDepth);
    this.result = simulateSwapRollback({ currentHeight: this.tip, lockupHeight: this.paid ?? this.tip, timeoutHeight: this.timeout, depth: this.depth, feeRate: 1, feeThreshold: 1 });
    // Without the first block the line covers the last day before the refund.
    const from = this.paid ?? this.timeout - 144, part = (height: number) => Math.max(0, Math.min(100, (height - from) / (this.timeout - from) * 100));
    this.donePart = part(this.result.ancestorHeight);
    this.lostPart = part(this.tip) - this.donePart;
  }

  private block(text: string): number | null {
    const digits = text.replace(/[\s,.#]/g, '');
    return /^\d{1,9}$/.test(digits) && Number(digits) > 0 && Number(digits) < 500000000 ? Number(digits) : null;
  }
}
