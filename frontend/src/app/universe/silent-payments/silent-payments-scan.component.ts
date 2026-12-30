import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Subject, Subscription, takeUntil } from 'rxjs';
import { scanSilentBundle, verifySilentBundle, SilentPaymentMatch, validateSilentScanInputs } from './silent-payments-scanner';
import { SilentPaymentsApiService } from './silent-payments.service';
import { checkScanKey, receiverKeys, ScanProblem } from './silent-keys';

const MOST = 144;

@Component({
  selector: 'app-silent-payments-scan',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <div class="top"><h1 i18n="@@mempool.silent.find">Find my payments</h1><a [routerLink]="api.path('/payments/silent')" i18n="@@mempool.silent.about">About silent payments</a></div>

      <form class="card" (ngSubmit)="startScan()">
        <label for="spendKey" i18n="@@mempool.silent.your">Your silent address</label>
        <textarea id="spendKey" name="spendPubkey" rows="3" maxlength="1100" spellcheck="false" autocomplete="off" autocapitalize="off" [placeholder]="api.network === 'mainnet' ? 'sp1...' : 'tsp1...'" [(ngModel)]="spendPubkey" [disabled]="isScanning"></textarea>
        <label for="scanKey" i18n="@@mempool.silent.scan-key">Scan key</label>
        <input id="scanKey" name="scanKey" type="password" maxlength="64" spellcheck="false" autocomplete="off" aria-describedby="scan-key-note" [(ngModel)]="scanKey" [disabled]="isScanning">
        <p id="scan-key-note" class="note">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" /></svg>
          <span i18n="@@mempool.silent.stays">Stays on this device. It finds payments and cannot spend them. Never paste your seed.</span>
        </p>

        <fieldset *ngIf="latest !== null" [disabled]="isScanning">
          <legend i18n="@@mempool.silent.how-many">How many blocks?</legend>
          <div class="pick"><button *ngFor="let way of ways" type="button" [attr.aria-pressed]="isLast(way.blocks)" (click)="back(way.blocks)">{{ way.text }}</button></div>
          <p class="note"><span i18n="@@mempool.silent.up-to">Up to block {{ latest | number }}</span><ng-container *ngIf="latestDay">, {{ latestDay | date: 'longDate' }}</ng-container>. <span i18n="@@mempool.silent.newer">Newer payments are not here yet.</span></p>
        </fieldset>
        <details [open]="latest === null"><summary i18n="@@mempool.silent.choose">Choose blocks</summary>
          <div class="range">
            <div><label for="startHeight" i18n="@@mempool.silent.from-block">From</label><input id="startHeight" name="startHeight" type="number" inputmode="numeric" min="0" [(ngModel)]="startHeight" [disabled]="isScanning"></div>
            <div><label for="endHeight" i18n="@@mempool.silent.to-block">To</label><input id="endHeight" name="endHeight" type="number" inputmode="numeric" min="0" [(ngModel)]="endHeight" [disabled]="isScanning"></div>
            <div><label for="maxLabel" i18n="@@mempool.silent.labels">Labels</label><input id="maxLabel" name="maxLabel" type="number" inputmode="numeric" min="0" max="100" [(ngModel)]="maxLabel" [disabled]="isScanning"></div>
          </div>
        </details>

        <div class="go">
          <button type="submit" class="btn btn-primary" *ngIf="!isScanning" [disabled]="!scanKey || !spendPubkey.trim()" i18n="@@mempool.silent.search">Search</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="isScanning" (click)="stop()" i18n="@@mempool.common.stop">Stop</button>
        </div>
      </form>

      <p *ngIf="errorMessage" class="card problem" role="alert">{{ errorMessage }}</p>

      <section *ngIf="isScanning || scanComplete || detectedOutputs.length" class="card" aria-live="polite">
        <div class="verdict">
          <svg *ngIf="isScanning" class="ring" viewBox="0 0 64 64" role="img" [attr.aria-label]="scanPercentage.toFixed(0) + '%'"><circle cx="32" cy="32" r="28" /><circle class="done" cx="32" cy="32" r="28" pathLength="100" [attr.stroke-dasharray]="scanPercentage + ' 100'" transform="rotate(-90 32 32)" /><text x="32" y="37" text-anchor="middle">{{ scanPercentage.toFixed(0) }}%</text></svg>
          <svg *ngIf="!isScanning" class="sign" [class.yes]="detectedOutputs.length" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="detectedOutputs.length ? 'm7.500 12.500 3 3 6-7' : 'M7.500 12h9'" /></svg>
          <div>
            <h2>{{ headline }}</h2>
            <p *ngIf="scannedBlocksCount">{{ scannedBlocksCount | number }} {{ scannedBlocksCount === 1 ? words.one : words.many }}{{ detectedOutputs.length ? ' ' + words.spent : '' }}</p>
          </div>
        </div>
        <ul *ngIf="detectedOutputs.length">
          <li *ngFor="let out of detectedOutputs"><a [routerLink]="api.path('/tx/' + out.txid)">
            <img src="/resources/universe/chains/bitcoin.svg" alt="" width="40" height="40">
            <span><strong>{{ out.amount_sats | number }} sats</strong><small i18n="@@mempool.silent.block">Block {{ out.height | number }}</small></span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </a></li>
        </ul>
        <div class="go" *ngIf="scanComplete && !isScanning && startHeight > 0"><button type="button" class="btn btn-outline-secondary" (click)="earlier()" i18n="@@mempool.silent.earlier">Search earlier blocks</button></div>
      </section>
    </div>
  `,
  styles: [`
    .silent { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    .top { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1.5rem; justify-content: space-between; margin-bottom: 1rem; }
    .top a { align-items: center; color: inherit; display: inline-flex; min-height: 44px; text-decoration: underline; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .problem { border: 2px solid var(--u-state-unavailable); font-weight: 600; }
    label, legend { display: block; font-size: 1rem; font-weight: 600; margin: 1rem 0 4px; }
    form > label:first-child, legend { margin-top: 0; }
    fieldset { border: 0; margin: 1rem 0 0; min-width: 0; padding: 0; }
    textarea, input { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .note { align-items: center; color: var(--u-text-secondary); display: flex; gap: .5rem; margin-top: .5rem; }
    .note svg { fill: none; flex: none; height: 24px; stroke: currentColor; stroke-linejoin: round; stroke-width: 2; width: 24px; }
    fieldset .note { display: block; }
    .pick { display: grid; gap: .5rem; grid-template-columns: repeat(3, 1fr); }
    .pick button { background: var(--u-surface-inset); border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font-weight: 600; min-height: 48px; }
    .pick button[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .range { display: grid; gap: .75rem; grid-template-columns: repeat(3, 1fr); }
    .range label { margin-top: 0; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .btn:focus-visible, a:focus-visible, textarea:focus-visible, input:focus-visible, summary:focus-visible, .pick button:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    summary { cursor: pointer; font-weight: 600; margin-top: .5rem; min-height: 44px; padding: .6rem 0; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { fill: none; flex: none; height: 64px; stroke: var(--u-text-secondary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 64px; }
    .verdict .yes { stroke: var(--u-state-proven); }
    .ring circle { stroke: var(--u-border-strong); stroke-width: 6; }
    .ring .done { stroke: var(--u-brand); }
    .ring text { fill: var(--u-text-primary); font-size: 15px; font-weight: 700; stroke: none; }
    ul { display: grid; gap: .5rem; list-style: none; margin: 1rem 0 0; padding: 0; }
    li a { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-sm); color: var(--u-text-primary); display: flex; gap: 1rem; min-height: 64px; padding: .5rem 1rem; text-decoration: none; }
    li a:hover { background: var(--u-brand-subtle); }
    li span { display: grid; flex: 1; min-width: 0; }
    li strong { font-size: 1.125rem; }
    li small { font-size: 1rem; }
    li svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 24px; }
    @media (prefers-reduced-motion: no-preference) { .ring .done { transition: stroke-dasharray .3s; } }
  `],
})
export class SilentPaymentsScanComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    one: $localize`:@@mempool.silent.searched-one:block searched.`,
    many: $localize`:@@mempool.silent.searched:blocks searched.`,
    spent: $localize`:@@mempool.silent.spent:Some may be spent already.`,
  };
  private readonly cancelled = new Subject<void>();
  readonly ways = [{ blocks: 10, text: '10' }, { blocks: 72, text: '72' }, { blocks: MOST, text: '144' }];
  scanKey = '';
  maxLabel = 0;
  /** The silent address, or a bare spend key. */
  spendPubkey = '';
  startHeight: number | null = null;
  endHeight: number | null = null;
  /** The newest block that can be searched. Null when nobody knows. */
  latest: number | null = null;
  latestDay: string | null = null;
  isScanning = false;
  scanComplete = false;
  scannedBlocksCount = 0;
  scanPercentage = 0;
  errorMessage: string | null = null;
  detectedOutputs: SilentPaymentMatch[] = [];
  private epoch = 0;
  private networkSub: Subscription;
  private coverage?: Subscription;
  constructor(public api: SilentPaymentsApiService, private cd: ChangeDetectorRef) {
    this.networkSub = api.networkChanges$.subscribe(() => {
      this.cancelScan(); this.errorMessage = null; this.latest = null; this.startHeight = null; this.endHeight = null; this.readLatest(); this.cd.markForCheck();
    });
  }
  ngOnInit(): void { this.readLatest(); }
  private readLatest(): void {
    this.coverage?.unsubscribe();
    this.coverage = this.api.getCoverage$?.().subscribe({
      next: coverage => {
        if (!Number.isSafeInteger(coverage.latest_indexed_height)) { return; }
        this.latest = coverage.latest_indexed_height; this.latestDay = coverage.last_updated;
        if (this.startHeight === null && this.endHeight === null) { this.back(this.ways[0].blocks); }
        this.cd.markForCheck();
      },
      error: () => { this.cd.markForCheck(); },
    });
  }
  back(blocks: number): void { this.endHeight = this.latest; this.startHeight = Math.max(0, this.latest - blocks + 1); }
  isLast(blocks: number): boolean { return this.endHeight === this.latest && this.startHeight === Math.max(0, this.latest - blocks + 1); }
  /** The key was wiped after the search, so it has to be pasted again. */
  earlier(): void {
    const blocks = this.endHeight - this.startHeight + 1;
    this.endHeight = this.startHeight - 1; this.startHeight = Math.max(0, this.endHeight - blocks + 1);
    this.scanComplete = false; this.detectedOutputs = []; this.scannedBlocksCount = 0;
    this.errorMessage = null; this.cd.markForCheck();
    setTimeout(() => document.getElementById('scanKey')?.focus());
  }
  cancelScan(): void { this.epoch++; this.cancelled.next(); this.scanKey = ''; this.isScanning = false; this.detectedOutputs = []; this.scanComplete = false; }
  /** Stopping keeps the payments already found. */
  stop(): void {
    const found = this.detectedOutputs; const at = this.startHeight + this.scannedBlocksCount;
    this.cancelScan(); this.detectedOutputs = found;
    this.errorMessage = $localize`:@@mempool.silent.stopped:Stopped at block ${at.toLocaleString('en-US')}:INTERPOLATION:. The rest is not searched yet.`;
  }
  ngOnDestroy(): void { this.cancelScan(); this.networkSub.unsubscribe(); this.coverage?.unsubscribe(); this.cancelled.complete(); }

  get headline(): string {
    const found = this.detectedOutputs.length;
    if (found) { return found === 1 ? $localize`:@@mempool.silent.found-one:1 payment found` : $localize`:@@mempool.silent.found:${found}:INTERPOLATION: payments found`; }
    return this.isScanning ? $localize`:@@mempool.silent.searching:Searching` : $localize`:@@mempool.silent.none-in:No payments in these blocks`;
  }

  async startScan(): Promise<void> {
    if (this.isScanning) { return; }
    const start = this.startHeight; const end = this.endHeight;
    const epoch = ++this.epoch; const network = this.api.network;
    this.cancelled.next();
    this.scanComplete = false; this.errorMessage = null;
    this.detectedOutputs = []; this.scannedBlocksCount = 0; this.scanPercentage = 0;
    let scanKey = this.scanKey.trim(); let spendKey: string;
    // A mistake keeps what was typed, so it can be corrected.
    try {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start) { throw new ScanProblem($localize`:@@mempool.silent.choose-which:Choose which blocks to search.`); }
      if (end - start >= MOST) { throw new ScanProblem($localize`:@@mempool.silent.most:Search at most ${MOST}:INTERPOLATION: blocks at a time.`); }
      if (this.latest !== null && end > this.latest) { throw new ScanProblem($localize`:@@mempool.silent.newest-here:Block ${this.latest.toLocaleString('en-US')}:INTERPOLATION: is the newest one here.`); }
      if (!Number.isSafeInteger(this.maxLabel) || this.maxLabel < 0 || this.maxLabel > 100) { throw new ScanProblem($localize`:@@mempool.silent.labels-range:Labels must be between 0 and 100.`); }
      const receiver = receiverKeys(this.spendPubkey, network); spendKey = receiver.spend;
      checkScanKey(scanKey, receiver.scan);
      validateSilentScanInputs(scanKey, spendKey, this.maxLabel);
    } catch (error) {
      this.errorMessage = error instanceof ScanProblem ? error.message : $localize`:@@mempool.silent.check-both:Check your address and scan key.`;
      this.cd.markForCheck(); return;
    }
    this.isScanning = true; this.cd.markForCheck();
    try {
      let previousHash: string | undefined;
      for (let height = start; height <= end; height++) {
        const manifest = await firstValueFrom(this.api.getBlockManifest$(height).pipe(takeUntil(this.cancelled)));
        if (epoch !== this.epoch) return;
        const raw = await firstValueFrom(this.api.getBlockBundleBytes$(height).pipe(takeUntil(this.cancelled)));
        if (epoch !== this.epoch) return;
        const bundle = await verifySilentBundle(raw, manifest, network, height);
        if (previousHash && bundle.previous_block_hash !== previousHash) throw replaced();
        const matches = await scanSilentBundle(bundle, scanKey, spendKey, this.maxLabel, () => epoch !== this.epoch);
        if (epoch !== this.epoch) return;
        this.detectedOutputs.push(...matches); this.scannedBlocksCount++;
        this.scanPercentage = this.scannedBlocksCount / (end - start + 1) * 100;
        previousHash = bundle.block_hash; this.cd.markForCheck();
      }
      // Confirm the final checkpoint still belongs to the source chain before reporting success.
      const finalManifest = await firstValueFrom(this.api.getBlockManifest$(end).pipe(takeUntil(this.cancelled)));
      if (finalManifest.block_hash !== previousHash) throw replaced();
      if (epoch === this.epoch) this.scanComplete = true;
    } catch (error: any) {
      if (epoch === this.epoch) {
        if (error instanceof ScanProblem) { this.detectedOutputs = []; this.scannedBlocksCount = 0; this.errorMessage = error.message; }
        // What was found stays. An unfinished search never says there was nothing.
        else { this.errorMessage = $localize`:@@mempool.silent.stopped:Stopped at block ${(start + this.scannedBlocksCount).toLocaleString('en-US')}:INTERPOLATION:. The rest is not searched yet.`; }
      }
    } finally {
      scanKey = '';
      if (epoch === this.epoch) { this.scanKey = ''; this.isScanning = false; this.cd.markForCheck(); }
    }
  }
}

function replaced(): ScanProblem { return new ScanProblem($localize`:@@mempool.silent.replaced:A block was replaced while searching. Search again.`); }
