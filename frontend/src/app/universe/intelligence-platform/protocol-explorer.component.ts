import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, timeout } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { artContentUrl, OnchainArtService, TxArt } from '@app/universe/art/onchain-art.service';
import { humanizeFieldName } from '@app/universe/field-label';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { IntelligenceApiService } from './intelligence-api.service';
import { Finding, findingsInData, findingsInTransaction, whatWasAsked } from './written-inside';

// Example runestone: OP_RETURN OP_13, one edict of 10000 units of rune
// 840000:1 to output 1 (Body tag, then LEB128 840000, 1, 10000, 1).
const SAMPLE_PAYLOAD = '6a5d0800c0a23301904e01';
const READ_MS = 30_000;

/** Real transactions, each known for what it carries. */
const FIRST_PICTURE = '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799';
const A_RUNE = '2bb85f4b004be6da54f766c17c1e855187327112c231ef2ff35ebad0ea67c69e';

@Component({
  selector: 'app-protocol-explorer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl wi-page">
      <h1 i18n="@@mempool.written.what-s-inside-a-payment">What’s inside a payment?</h1>
      <p class="wi-sub" i18n="@@mempool.written.pictures-tokens-and-messages-writt">Pictures, tokens and messages written in Bitcoin.</p>

      <form class="wi-ask" (ngSubmit)="look()">
        <input type="text" name="input" placeholder="Payment ID" i18n-placeholder="@@mempool.stuck.id" aria-label="Payment ID, or raw data in hex" i18n-aria-label="@@mempool.written.payment-id-or-raw-data-in-hex" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="decodeInput" [attr.aria-invalid]="unreadable || null" [attr.aria-describedby]="unreadable ? 'wi-hint' : null">
        <button type="submit" class="wi-button main" [disabled]="decoding || !decodeInput.trim()" i18n="@@mempool.swap.look">Look inside</button>
      </form>
      <p class="wi-hint" id="wi-hint" role="alert" *ngIf="unreadable" i18n="@@mempool.written.that-is-not-a-payment-id-or-raw-da">That is not a payment ID or raw data.</p>

      <ul class="wi-examples" *ngIf="!decoded && !decoding && !decodeError" aria-label="Examples" i18n-aria-label="@@mempool.written.examples">
        <li *ngFor="let example of examples"><button type="button" (click)="open(example.txid)">
          <img [src]="example.image" alt="" width="64" height="64" [class]="example.tile" [class.pixel]="example.pixel"><b>{{ example.name }}</b>
        </button></li>
        <li><button type="button" (click)="loadSamplePayload()"><span class="wi-hex" aria-hidden="true">6a5d<br>0800</span><b i18n="@@24f6712735b6a31f5d34e127ba96c0295fd4d3bd">Raw data</b><span class="u-sample-badge" i18n="@@mempool.written.sample">Sample</span></button></li>
      </ul>

      <div class="wi-card wi-wait" *ngIf="decoding && !findings.length" role="status"><span class="wi-ring" aria-hidden="true"></span><ng-container i18n="@@mempool.written.looking">Looking…</ng-container></div>
      <div class="wi-card wi-wait" *ngIf="decodeError">
        <span role="alert">{{ decodeError }}</span>
        <button type="button" class="wi-button" *ngIf="canRetry" (click)="look()" i18n="@@mempool.common.try-again">Try again</button>
        <button type="button" class="wi-button" (click)="resetDecode()" i18n="@@mempool.written.start-again">Start again</button>
      </div>

      <section *ngIf="decoded || findings.length" aria-label="What is inside" i18n-aria-label="@@mempool.written.what-is-inside">
        <div class="wi-bar"><a *ngIf="txid" [routerLink]="['/tx' | relativeUrl, txid]" i18n="@@mempool.written.open-the-payment">Open the payment</a><span class="u-sample-badge" *ngIf="isSample" i18n="@@mempool.swap.sample">Sample data</span><button type="button" class="wi-button" (click)="resetDecode()" i18n="@@mempool.written.start-again">Start again</button></div>
        <p class="wi-card wi-wait" *ngIf="decoded && !findings.length && !partial" role="status">{{ txid ? txt.justAPaymentNothingWrittenInsid : txt.nothingWeRecognise }}</p>
        <p class="wi-partial" *ngIf="partial" role="status"><ng-container i18n="@@mempool.written.some-of-it-could-not-be-read">Some of it could not be read.</ng-container>&ngsp;<button type="button" class="wi-button" (click)="look()" i18n="@@mempool.common.try-again">Try again</button></p>
        <ul class="wi-found">
          <li *ngFor="let found of findings" class="wi-card" [class.wide]="found.text">
            <img class="wi-picture" *ngIf="found.image && !broken.has(found.image)" [src]="found.image" alt="" (error)="broken.add(found.image)">
            <blockquote *ngIf="found.text">{{ found.text }}</blockquote>
            <div class="wi-line">
              <img *ngIf="found.logo as logo; else note" [src]="logo.src" [ngClass]="'u-logo-tile-' + logo.tile" alt="" width="40" height="40">
              <ng-template #note><span class="wi-note" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M4 5h16v11H9l-5 4z" /></svg></span></ng-template>
              <span><a *ngIf="found.link; else plain" [routerLink]="found.link">{{ found.title }}</a><ng-template #plain><b>{{ found.title }}</b></ng-template>
                <small *ngIf="found.detail">{{ found.detail }}</small><small class="wi-problem" *ngIf="found.problem">{{ found.problem }}</small></span>
            </div>
          </li>
        </ul>
        <p class="wi-sub" *ngIf="decoding" role="status" i18n="@@mempool.written.still-looking">Still looking…</p>
        <details class="wi-fold" *ngIf="decodedResults.length"><summary i18n="@@mempool.written.all-details">All details</summary><pre tabindex="0">{{ decodedResults | json }}</pre></details>
      </section>

      <section *ngIf="protocols.length" class="reads" aria-labelledby="decoder-reads">
        <h2 id="decoder-reads" i18n="@@mempool.written.what-it-reads">What it reads</h2>
        <ul>
          <li *ngFor="let p of protocols">
            <a [href]="p.specification_url" target="_blank" rel="noopener" [attr.aria-label]="nameOf(p)">
              <span class="mark" [class.light]="logo(p.protocol_id)?.tile === 'light'">
                <img *ngIf="logo(p.protocol_id) as l; else pLetter" [src]="l.src" alt="" width="36" height="36" loading="lazy">
                <ng-template #pLetter>{{ nameOf(p).charAt(0) }}</ng-template>
              </span>
              <strong>{{ nameOf(p) }}</strong>
            </a>
          </li>
        </ul>
      </section>
    </div>
  `,
  styles: [`
    .wi-page { padding-block: var(--u-space-5) var(--u-space-7); }
    .wi-page h1 { margin: 0; }
    .wi-sub { color: var(--u-text-secondary); }
    .wi-ask { display: flex; flex-wrap: wrap; gap: var(--u-space-3); max-width: 44rem; }
    .wi-ask input { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); flex: 1 1 16rem; font-size: 1rem; min-height: 3rem; min-width: 0; padding: 0 var(--u-space-4); }
    .wi-ask input::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .wi-hint { color: var(--u-state-unavailable); margin: var(--u-space-2) 0 0; }
    .wi-button { align-items: center; background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); display: inline-flex; font-weight: 600; justify-content: center; min-height: 2.75rem; padding: 0 var(--u-space-4); text-decoration: none; }
    .wi-button:hover:not(:disabled, .main) { background: var(--u-surface-hover); }
    .wi-button.main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); flex: 0 1 auto; min-height: 3rem; padding: 0 var(--u-space-5); }
    .wi-button.main:disabled { background: var(--u-surface-sunken); border-color: var(--u-border-strong); color: var(--u-text-secondary); }
    .wi-examples { display: grid; gap: var(--u-space-3); grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); list-style: none; margin: var(--u-space-5) 0 0; max-width: 44rem; padding: 0; }
    .wi-examples li { display: grid; }
    .wi-examples button { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: var(--u-space-2); justify-items: center; padding: var(--u-space-4) var(--u-space-2); }
    .wi-examples button:hover { background: var(--u-surface-hover); }
    .wi-examples img, .wi-hex { border-radius: var(--u-radius-md); height: 4rem; object-fit: contain; width: 4rem; }
    .pixel { image-rendering: pixelated; }
    .wi-hex { align-content: center; background: var(--u-surface-sunken); display: grid; font-family: monospace; }
    .wi-card { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: var(--u-space-4); }
    .wi-wait { align-items: center; color: var(--u-text-secondary); display: flex; flex-direction: column; gap: var(--u-space-3); justify-content: center; margin: var(--u-space-5) 0 0; min-height: 10rem; text-align: center; }
    .wi-ring { animation: wi-turn 1s linear infinite; border: 3px solid var(--u-border-strong); border-radius: 50%; border-top-color: var(--u-brand); height: 2rem; width: 2rem; }
    @keyframes wi-turn { to { transform: rotate(360deg); } }
    .wi-bar { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-3); justify-content: space-between; margin: var(--u-space-5) 0 var(--u-space-3); }
    .wi-bar a { align-items: center; display: inline-flex; min-height: 2.75rem; text-decoration: underline; }
    .wi-found { display: grid; gap: var(--u-space-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); list-style: none; margin: 0; padding: 0; }
    .wi-found > li { align-content: end; display: grid; gap: var(--u-space-3); min-width: 0; }
    .wi-found > .wide { grid-column: 1 / -1; }
    .wi-picture { background: var(--u-surface-sunken); border-radius: var(--u-radius-md); height: 14rem; image-rendering: pixelated; object-fit: contain; width: 100%; }
    .wi-found blockquote { font-size: 1.5rem; line-height: 1.35; margin: 0; max-height: 20rem; overflow: auto; overflow-wrap: anywhere; white-space: pre-wrap; }
    .wi-line { align-items: center; display: flex; gap: var(--u-space-3); min-width: 0; }
    .wi-line > img, .wi-note { border-radius: var(--u-radius-md); flex: none; height: 2.5rem; object-fit: contain; width: 2.5rem; }
    .wi-line > span:last-child { display: grid; min-width: 0; overflow-wrap: anywhere; }
    .wi-line a { align-items: center; display: inline-flex; font-weight: 600; min-height: 2.75rem; text-decoration: underline; }
    .wi-line small { color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    .wi-line .wi-problem { color: var(--u-state-unavailable); font-weight: 600; }
    .wi-note { align-items: center; background: var(--u-surface-sunken); display: flex; justify-content: center; }
    .wi-note svg { fill: none; height: 1.4rem; stroke: currentColor; stroke-linejoin: round; stroke-width: 2; width: 1.4rem; }
    .wi-partial { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-3); }
    .wi-fold { margin-top: var(--u-space-4); }
    .wi-fold summary { cursor: pointer; font-weight: 600; min-height: 2.75rem; padding: 0.75rem 0; }
    .wi-fold pre { background: var(--u-surface-sunken); border-radius: var(--u-radius-md); color: var(--u-text-primary); max-height: 24rem; overflow: auto; padding: var(--u-space-3); }
    .mark {
      align-items: center; background: #12091c; border-radius: 16px; color: #f3e2a4; display: flex; flex: none;
      font-size: 1.35rem; font-weight: 850; height: 60px; justify-content: center; overflow: hidden; width: 60px;
    }
    .mark.light { background: #fff; }
    .mark img { height: 36px; object-fit: contain; width: 36px; }
    .reads { margin-top: 3rem; }
    .reads h2 { font-size: 1.35rem; font-weight: 800; margin: 0 0 1rem; }
    .reads ul { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); list-style: none; margin: 0; padding: 0; }
    .reads a {
      align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 20px;
      color: var(--u-text-primary); display: flex; flex-direction: column; gap: 12px; height: 100%; padding: 22px 12px;
      text-align: center; text-decoration: none; transition: transform 0.15s, border-color 0.15s;
    }
    .reads a:hover { border-color: var(--u-brand-border); transform: translateY(-2px); }
    @media (min-width: 768px) { .reads ul { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (prefers-reduced-motion: reduce) { .wi-ring { animation-duration: 4s; } .reads a { transition: none; } .reads a:hover { transform: none; } }
  `],
})
export class ProtocolExplorerComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    justAPaymentNothingWrittenInsid: $localize`:@@mempool.inside.just-a-payment-nothing-written-insid:Just a payment. Nothing written inside.`,
    nothingWeRecognise: $localize`:@@mempool.inside.nothing-we-recognise:Nothing we recognise.`,
  };
  readonly examples = [
    { name: 'First picture', txid: FIRST_PICTURE, image: artContentUrl(FIRST_PICTURE + 'i0'), tile: '', pixel: true },
    { name: 'A rune', txid: A_RUNE, image: '/resources/universe/protocols/runes.png', tile: 'u-logo-tile-dark', pixel: false },
  ];
  /** The protocols the decoder knows, each with its own logo. */
  protocols: any[] = [];
  decodeInput = '';
  decodedResults: any[] = [];
  findings: Finding[] = [];
  /** The transaction being shown, or null for raw data. */
  txid: string | null = null;
  /** True once a request completed, so an empty result is shown as such. */
  decoded = false;
  decoding = false;
  decodeError: string | null = null;
  canRetry = true;
  unreadable = false;
  /** One of the two reads failed, so there may be more inside than is shown. */
  partial = false;
  broken = new Set<string>();

  private roster?: Subscription;
  private decodeSubscription?: Subscription;
  private decodeVersion = 0;
  private destroyed = false;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    @Optional() private transactions: ElectrsApiService = null,
    @Optional() private art: OnchainArtService = null,
  ) {}

  ngOnInit(): void {
    this.roster = this.api.getProtocolAdapters$().subscribe({
      next: (res) => { this.protocols = res?.protocols || []; this.cdr.markForCheck(); },
      // The list is an extra. Without it the page still answers.
      error: () => undefined,
    });
  }

  logo(id: string): { readonly src: string; readonly tile: 'light' | 'dark' } | null { return protocolLogo(id); }
  nameOf(p: { readonly name?: string; readonly protocol_id: string }): string {
    return p.name?.replace(/ (Protocol|Token Standard)$/, '') || humanizeFieldName(p.protocol_id);
  }

  get isSample(): boolean { return (this.decodeInput || '').trim() === SAMPLE_PAYLOAD; }

  open(txid: string): void {
    if (this.destroyed || this.decoding) { return; }
    this.decodeInput = txid;
    this.look();
  }

  loadSamplePayload(): void {
    if (this.destroyed || this.decoding) return;
    this.decodeInput = SAMPLE_PAYLOAD;
    this.decodePayload();
  }

  /** A transaction ID opens the transaction; anything else in hex goes to the decoder. */
  look(): void {
    if (this.destroyed || this.decoding) { return; }
    const asked = whatWasAsked(this.decodeInput);
    if (asked.kind === 'tx') { this.readTransaction(asked.value); }
    else if (asked.kind === 'hex') { this.decodePayload(); }
    else {
      this.clearAnswer();
      this.unreadable = asked.kind === 'unreadable';
      this.cdr.markForCheck();
    }
  }

  private clearAnswer(): void {
    this.decodeSubscription?.unsubscribe();
    this.decodeSubscription = undefined;
    this.decodedResults = []; this.findings = []; this.txid = null; this.broken.clear();
    this.decoded = this.decoding = this.unreadable = this.partial = false;
    this.decodeError = null; this.canRetry = true;
  }

  private readTransaction(txid: string): void {
    this.clearAnswer();
    const version = ++this.decodeVersion;
    const current = (): boolean => !this.destroyed && version === this.decodeVersion;
    this.txid = txid;
    this.decoding = true;
    // Each read is undefined while it runs and null when it failed.
    let tx: unknown, art: TxArt | null | undefined = this.art?.available ? undefined : null;
    const show = (): void => {
      this.findings = findingsInTransaction(tx, art ?? null);
      this.decoding = tx === undefined || art === undefined;
      if (!this.decoding && tx === null && !this.findings.length) { fail($localize`:@@mempool.common.off:Not available right now.`, true); return; }
      this.decoded = !this.decoding;
      this.partial = this.decoded && (tx === null || art === null);
      this.cdr.markForCheck();
    };
    const fail = (message: string, canRetry: boolean): void => {
      this.clearAnswer();
      this.decodeError = message; this.canRetry = canRetry;
      this.cdr.markForCheck();
    };
    this.decodeSubscription = new Subscription();
    this.decodeSubscription.add(this.transactions.getTransaction$(txid).pipe(timeout(READ_MS)).subscribe({
      next: (answer) => { if (current()) { tx = answer ?? null; show(); } },
      error: (error) => {
        if (!current()) { return; }
        if (error?.status === 404) { fail('No payment with this ID.', false); } else { tx = null; show(); }
      },
    }));
    if (art === undefined && this.decoding) {
      // The service answers null when it could not read, and an empty list when there is nothing.
      this.decodeSubscription.add(this.art.tx$(txid).subscribe((answer) => { if (current()) { art = answer; show(); } }));
    }
    this.cdr.markForCheck();
  }

  resetDecode(): void {
    ++this.decodeVersion;
    this.clearAnswer();
    this.decodeInput = '';
    this.cdr.markForCheck();
  }

  decodePayload(): void {
    if (this.destroyed || this.decoding || !this.decodeInput.trim()) return;
    const input = this.decodeInput.trim();
    this.clearAnswer();
    const version = ++this.decodeVersion;
    this.decoding = true;
    this.cdr.markForCheck();

    this.decodeSubscription = this.api.decodeProtocolPayload$(input).subscribe({
        next: (res) => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodedResults = res?.decoded || [];
          this.findings = findingsInData(this.decodedResults);
          this.decoded = true;
          this.decoding = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodeError = $localize`:@@mempool.common.off:Not available right now.`;
          this.decoding = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    ++this.decodeVersion;
    this.decodeSubscription?.unsubscribe();
    this.roster?.unsubscribe();
  }
}
