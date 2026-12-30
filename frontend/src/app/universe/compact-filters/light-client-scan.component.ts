import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy, OnInit, Optional } from '@angular/core';
import { Subscription, tap } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { CompactFiltersApiService } from './compact-filters.service';
import { cameWrong, readInParts } from './filter-parts';
import { LightHeadComponent } from './light-client-look';
import { scanScript, scanFilterRange } from './local-filter-scan';

const STEP = 32;
interface Seen { height: number; hash: string | null }

@Component({
  selector: 'app-light-client-scan',
  standalone: true,
  imports: [LightHeadComponent, RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl private">
      <app-light-head heading="Check an address privately" i18n-heading="@@mempool.light.check-an-address-privately"></app-light-head>

      <form class="card" (ngSubmit)="startScan()">
        <label for="light-client-scan-descriptor" i18n="@@mempool.light-scan.bitcoin-address">Bitcoin address</label>
        <textarea id="light-client-scan-descriptor" name="descriptor" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="bc1..." [(ngModel)]="descriptor" (ngModelChange)="edited()"></textarea>
        <p class="note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" /></svg><ng-container i18n="@@mempool.light-scan.the-address-stays-on-this-device-w">The address stays on this device. We never see it.</ng-container></p>
        <details [open]="!known"><summary i18n="@@mempool.plan-node.options">Options</summary>
          <div class="range">
            <div><label for="light-client-scan-start" i18n="@@mempool.light-scan.from-block">From block</label><input type="number" inputmode="numeric" id="light-client-scan-start" name="start" [(ngModel)]="startHeight" (ngModelChange)="chose()"></div>
            <div><label for="light-client-scan-end" i18n="@@mempool.light-scan.to-block">To block</label><input type="number" inputmode="numeric" id="light-client-scan-end" name="end" [(ngModel)]="endHeight" (ngModelChange)="chose()"></div>
          </div>
          <label for="filter-scan-network" i18n="@@mempool.light-scan.network">Network</label>
          <select id="filter-scan-network" name="network" [(ngModel)]="network" (ngModelChange)="chose()"><option value="main">Bitcoin</option><option value="test">Testnet</option><option value="testnet4">Testnet4</option><option value="signet">Signet</option><option value="regtest">Regtest</option></select>
          <label for="filter-offline" i18n="@@mempool.light-scan.your-own-filter-data">Your own filter data</label>
          <textarea id="filter-offline" name="offline" rows="2" spellcheck="false" placeholder="Leave empty to use ours" i18n-placeholder="@@mempool.light-scan.leave-empty-to-use-ours" [(ngModel)]="offlineRange" (ngModelChange)="edited()"></textarea>
        </details>
        <div class="go">
          <button type="submit" class="btn btn-primary" *ngIf="!scanning" [disabled]="!descriptor.trim()" i18n="@@mempool.common.check">Check</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="scanning" (click)="cancelScan()" i18n="@@mempool.common.stop">Stop</button>
        </div>
      </form>

      <p *ngIf="error" class="card problem" role="alert">{{ error }}</p>

      <section *ngIf="scanning || blocks.length" class="card" aria-live="polite">
        <h2>{{ headline }}</h2>
        <p *ngIf="blocks.length" i18n="@@mempool.light-scan.blocks-n-to-n-about-n">Blocks {{ blocks[0].height | number }} to {{ blocks[blocks.length - 1].height | number }}, about {{ reach }}.</p>
        <div class="chain" aria-hidden="true"><span *ngFor="let block of drawn" [class.wait]="!block" [class.hit]="block?.hash"></span></div>
        <ul *ngIf="hits.length"><li *ngFor="let hit of hits"><a [routerLink]="['/block/' | relativeUrl, hit.hash]">
          <img src="/resources/universe/chains/bitcoin.svg" alt="" width="40" height="40"><strong i18n="@@mempool.snapshot.block-n">Block {{ hit.height | number }}</strong>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
        </a></li></ul>
        <div class="go" *ngIf="blocks.length && !scanning">
          <button type="button" class="btn btn-outline-secondary" *ngIf="blocks[0].height > 0 && !offlineRange.trim()" (click)="earlier()" i18n="@@mempool.light-scan.look-further-back">Look further back</button>
          <a *ngIf="hits.length && plainAddress" class="btn btn-outline-secondary" [routerLink]="['/address/' | relativeUrl, plainAddress]"><ng-container i18n="@@mempool.light-scan.show-payments">Show payments</ng-container><small i18n="@@mempool.light-scan.we-will-see-the-address">We will see the address</small></a>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .private { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .problem { border: 2px solid var(--u-state-unavailable); font-weight: 600; }
    label { display: block; font-size: 1rem; font-weight: 600; margin: 1rem 0 4px; }
    form > label:first-child, .range label { margin-top: 0; }
    textarea, input, select { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .note { align-items: center; color: var(--u-text-secondary); display: flex; gap: .5rem; margin-top: .5rem; }
    .note svg { fill: none; flex: none; height: 24px; stroke: currentColor; stroke-linejoin: round; stroke-width: 2; width: 24px; }
    .range { display: grid; gap: .75rem; grid-template-columns: 1fr 1fr; }
    summary { cursor: pointer; font-weight: 600; margin-top: .5rem; min-height: 44px; padding: .6rem 0; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; flex-direction: column; justify-content: center; min-height: 48px; }
    .btn small { font-size: .875rem; font-weight: 400; }
    .btn:focus-visible, a:focus-visible, textarea:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .chain { display: grid; gap: 6px; grid-template-columns: repeat(16, 1fr); margin: 1rem 0; }
    .chain span { aspect-ratio: 1; background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: 4px; }
    .chain .wait { background: transparent; border-style: dashed; }
    .chain .hit { background: #f7931a; border-color: #f7931a; box-shadow: 0 0 0 3px var(--u-surface-raised), 0 0 0 5px #f7931a; }
    ul { display: grid; gap: .5rem; list-style: none; margin: 0; padding: 0; }
    li a { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-sm); color: var(--u-text-primary); display: flex; gap: 1rem; min-height: 64px; padding: .5rem 1rem; text-decoration: none; }
    li a:hover { background: var(--u-brand-subtle); }
    li strong { flex: 1; font-size: 1.125rem; }
    li svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 24px; }
    @media (prefers-reduced-motion: no-preference) { .wait { animation: look 1.6s infinite; } .wait:nth-child(3n) { animation-delay: .3s; } .wait:nth-child(3n + 1) { animation-delay: .6s; } }
    @keyframes look { 50% { background: var(--u-brand-subtle); border-color: var(--u-brand); } }
  `],
})
export class LightClientScanComponent implements OnInit, OnDestroy {
  offlineRange = '';
  descriptor = '';
  startHeight: number | null = null;
  endHeight: number | null = null;
  network = 'main';
  scanning = false;
  scanResults: any = null;
  /** Every block looked at so far, oldest first. The hash is only there when something was found. */
  blocks: Seen[] = [];
  error: string | null = null;
  known = false;
  left = 0;
  private own = false;
  private request?: Subscription;
  private tip?: Subscription;
  constructor(private cdr: ChangeDetectorRef, private api: CompactFiltersApiService, @Optional() private state?: StateService, @Optional() private ws?: WebsocketService) {}

  ngOnInit(): void {
    this.ws?.want(['blocks']);
    // The newest blocks are the useful ones. Once the reader chooses blocks, new ones no longer move the range.
    this.tip = this.state?.chainTip$.subscribe(height => {
      if (!(height > 0) || this.own || this.scanning || this.blocks.length || this.state.network) { return; }
      this.known = true; this.endHeight = height; this.startHeight = Math.max(0, height - STEP + 1); this.cdr.markForCheck();
    });
  }

  get hits(): Seen[] { return this.blocks.filter(block => block.hash).reverse(); }
  /** Blocks still to come are drawn as waiting. */
  get drawn(): (Seen | null)[] { return [...Array.from({ length: this.left }, () => null), ...this.blocks]; }
  get headline(): string {
    if (this.scanning) { return $localize`:@@mempool.light-scan.looking:Looking`; }
    const found = this.hits.length;
    return found === 1 ? $localize`:@@mempool.light-scan.found-one:Activity in 1 block` : found ? $localize`:@@mempool.light-scan.found:Activity in ${found}:n: blocks` : $localize`:@@mempool.light-scan.no-activity-in-these-blocks:No activity in these blocks`;
  }
  get reach(): string {
    const hours = this.blocks.length / 6;
    return hours < 1.5 ? $localize`:@@mempool.light-scan.minutes:${this.blocks.length * 10}:n: minutes` : hours < 36 ? $localize`:@@mempool.light-scan.hours:${Math.round(hours)}:n: hours` : $localize`:@@mempool.light-scan.days:${Math.round(hours / 24)}:n: days`;
  }
  get plainAddress(): string { const text = this.descriptor.trim(); return this.network === 'main' && /^[a-z0-9]{25,90}$/i.test(text) ? text : ''; }

  edited(): void { this.request?.unsubscribe(); this.scanning = false; this.left = 0; this.scanResults = null; this.blocks = []; this.error = null; }
  chose(): void { this.own = true; this.edited(); }

  startScan(): void { this.edited(); this.read(this.startHeight, this.endHeight); }
  earlier(): void {
    const end = this.blocks[0].height - 1;
    this.error = null; this.read(Math.max(0, end - STEP + 1), end);
  }

  private read(start: number | null, end: number | null): void {
    let script: Uint8Array;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) { this.error = $localize`:@@mempool.light-scan.choose-which-blocks-to-check:Choose which blocks to check.`; return; }
    if (end - start >= STEP) { this.error = $localize`:@@mempool.light-scan.most:Check at most ${STEP}:n: blocks at a time.`; return; }
    try { script = scanScript(this.descriptor, this.network); } catch (error) { this.error = (error as Error).message; return; }
    // Throws when the filters do not check out, so nothing unchecked is ever drawn.
    const look = (ranges: any, from: number, to: number): void => {
      const found = scanFilterRange(ranges, script, from, to, this.network);
      this.scanResults = found;
      const seen = Array.from({ length: to - from + 1 }, (_, i) => ({ height: from + i, hash: found.matches.find(match => match.height === from + i)?.hash ?? null }));
      this.blocks = [...seen, ...this.blocks];
    };
    const wrong = $localize`:@@mempool.light-scan.the-block-data-did-not-check-out-so:The block data did not check out, so there is no answer.`;
    const done = (error: string | null = null): void => { script.fill(0); this.scanning = false; this.left = 0; if (error) { this.error = error; } this.cdr.markForCheck(); };
    if (this.offlineRange.trim()) {
      let ranges: any;
      try { if (this.offlineRange.length > 4100000) { throw Error(); } ranges = JSON.parse(this.offlineRange); }
      catch { done($localize`:@@mempool.light-scan.your-filter-data-is-not-valid:Your filter data is not valid.`); return; }
      try { look(ranges, start, end); done(); } catch { done(wrong); }
      return;
    }
    this.scanning = true; this.left = end - start + 1;
    const before = this.blocks.length;
    this.request = readInParts((from, to) => this.api.getRanges$(from, to, this.network), start, end).pipe(tap(part => look(part.ranges, part.start, part.end))).subscribe({
      next: part => { this.left = part.start - start; this.cdr.markForCheck(); },
      error: error => done(cameWrong(error) ? wrong : this.blocks.length > before ? $localize`:@@mempool.light-scan.we-could-not-get-older-blocks-right:We could not get older blocks right now. There may be activity in them.` : $localize`:@@mempool.light-scan.not-available-right-now-this-does-no:Not available right now. This does not mean there was no activity.`),
      complete: () => done(),
    });
  }

  /** Stopping keeps the blocks already checked. */
  cancelScan(): void { this.request?.unsubscribe(); this.scanning = false; this.left = 0; this.cdr.markForCheck(); }
  ngOnDestroy(): void { this.edited(); this.tip?.unsubscribe(); this.descriptor = ''; this.offlineRange = ''; }
}
