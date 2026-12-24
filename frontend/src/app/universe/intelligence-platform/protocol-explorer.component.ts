import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { humanizeFieldName } from '@app/universe/field-label';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { IntelligenceApiService } from './intelligence-api.service';

// Example runestone: OP_RETURN OP_13, one edict of 10000 units of rune
// 840000:1 to output 1 (Body tag, then LEB128 840000, 1, 10000, 1).
const SAMPLE_PAYLOAD = '6a5d0800c0a23301904e01';

@Component({
  selector: 'app-protocol-explorer',
  standalone: true,
  imports: [FactListComponent, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page container-xl">
      <header>
        <h1>Decoder</h1>
        <p>See what is written inside a Bitcoin transaction.</p>
      </header>

      <form class="decode" (ngSubmit)="decodePayload()">
        <label class="sr-only" for="decodeInput">Script or witness, as hex</label>
        <input id="decodeInput" name="decodeInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
               [(ngModel)]="decodeInput" placeholder="Paste hex">
        <button *ngIf="decodeInput" type="button" class="ghost" aria-label="Clear" (click)="resetDecode()">✕</button>
        <button type="submit" class="go" [disabled]="decoding || !decodeInput.trim()">{{ decoding ? 'Decoding…' : 'Decode' }}</button>
      </form>
      <button *ngIf="!decodeInput" type="button" class="example" (click)="loadSamplePayload()">Try an example</button>

      <p *ngIf="decodeError" class="note" role="alert">{{ decodeError }}</p>
      <p *ngIf="decoded && !decodedResults.length && !decoding && !decodeError" class="note" role="status">Nothing we recognise in there.</p>

      <section *ngFor="let dec of decodedResults" class="result" aria-live="polite">
        <header>
          <span class="mark" [class.light]="logo(dec.protocol_id)?.tile === 'light'">
            <img *ngIf="logo(dec.protocol_id) as l; else letter" [src]="l.src" alt="" width="36" height="36">
            <ng-template #letter>{{ dec.protocol_name?.charAt(0) }}</ng-template>
          </span>
          <div>
            <h2>{{ dec.protocol_name }}</h2>
            <span class="state" [class.ok]="dec.status === 'decoded'">{{ statusLabel(dec.status) }}</span>
            <span *ngIf="isSample" class="u-sample-badge">Sample data</span>
          </div>
        </header>
        <ul *ngIf="dec.issues?.length" class="issues">
          <li *ngFor="let issue of dec.issues">{{ issue }}</li>
        </ul>
        <app-fact-list [record]="dec.parameters"></app-fact-list>
      </section>

      <section *ngIf="protocols.length" class="reads" aria-labelledby="decoder-reads">
        <h2 id="decoder-reads">What it reads</h2>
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
    .page { max-width: 960px; padding-block: 2.5rem 4rem; }
    header h1 { font-size: clamp(1.75rem, 1.2rem + 2vw, 2.6rem); font-weight: 800; letter-spacing: -0.03em; margin: 0 0 0.35rem; }
    header p { color: var(--u-text-secondary); margin: 0 0 1.5rem; }
    .decode {
      align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 999px;
      box-shadow: var(--u-shadow-md); display: flex; gap: 6px; padding: 6px 6px 6px 22px;
    }
    .decode:focus-within { border-color: var(--u-brand); box-shadow: 0 0 0 3px var(--u-brand-subtle); }
    .decode input {
      background: transparent; border: 0; color: var(--u-text-primary); flex: 1; font-family: var(--u-font-data);
      min-height: 48px; min-width: 0; outline: 0;
    }
    .decode input::placeholder { color: var(--u-text-muted); }
    button { border: 0; border-radius: 999px; cursor: pointer; font-weight: 700; min-height: 44px; }
    button:focus-visible, a:focus-visible, pre:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .go { background: var(--u-brand); color: var(--u-brand-contrast); padding: 0 24px; }
    .go:disabled { background: var(--u-surface-hover); color: var(--u-text-muted); cursor: not-allowed; }
    .ghost { background: transparent; color: var(--u-text-secondary); width: 44px; }
    .example { background: var(--u-brand-subtle); color: var(--u-brand); margin-top: 14px; padding: 0 18px; }
    .note { color: var(--u-text-secondary); margin: 1.25rem 0 0; }
    .result {
      animation: rise 0.35s ease-out; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 20px;
      margin-top: 1.5rem; padding: 20px;
    }
    .result header { align-items: center; display: flex; gap: 14px; }
    .result h2 { font-size: 1.15rem; font-weight: 800; margin: 0 0 2px; }
    .state { color: var(--u-state-partial); font-size: var(--u-text-sm); font-weight: 600; margin-right: 8px; }
    .state.ok { color: var(--u-state-proven); }
    .issues { color: var(--u-text-secondary); font-size: var(--u-text-sm); margin: 12px 0 0; padding-left: 18px; }
    pre {
      background: var(--u-surface-raised); border-radius: 14px; color: var(--u-text-primary); font-size: var(--u-text-sm);
      margin: 16px 0 0; max-height: 26rem; overflow: auto; padding: 16px; white-space: pre-wrap; word-break: break-word;
    }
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
    @media (max-width: 575.98px) { .go { padding: 0 18px; } .decode { padding-left: 16px; } }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
    @media (prefers-reduced-motion: reduce) { .result { animation: none; } .reads a { transition: none; } .reads a:hover { transform: none; } }
  `],
})
export class ProtocolExplorerComponent implements OnInit, OnDestroy {
  protocols: any[] = [];
  decodeInput = '';
  decodedResults: any[] = [];
  /** True once a decode request completed, so an empty result is shown as such. */
  decoded = false;
  decoding = false;
  decodeError: string | null = null;
  loading = false;

  private subs: Subscription[] = [];
  private decodeSubscription?: Subscription;
  private decodeVersion = 0;
  private destroyed = false;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loading = true;
    this.subs.push(
      this.api.getProtocolAdapters$().subscribe({
        next: (res) => {
          this.protocols = res?.protocols || [];
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loading = false;
          this.cdr.markForCheck();
        },
      })
    );
  }

  get isSample(): boolean { return (this.decodeInput || '').trim() === SAMPLE_PAYLOAD; }

  loadSamplePayload(): void {
    if (this.destroyed || this.decoding) return;
    this.decodeInput = SAMPLE_PAYLOAD;
    this.decodePayload();
  }

  statusLabel(status: string): string {
    return status === 'decoded' ? 'Decoded' : status === 'incomplete' ? 'Partly decoded' : 'Could not decode';
  }

  logo(id: string): { readonly src: string; readonly tile: 'light' | 'dark' } | null {
    return protocolLogo(id);
  }

  nameOf(p: { readonly name?: string; readonly protocol_id: string }): string {
    return p.name?.replace(/ (Protocol|Token Standard)$/, '') || humanizeFieldName(p.protocol_id);
  }

  resetDecode(): void {
    ++this.decodeVersion;
    this.decodeSubscription?.unsubscribe();
    this.decodeSubscription = undefined;
    this.decoding = false;
    this.decodeInput = '';
    this.decodedResults = [];
    this.decoded = false;
    this.decodeError = null;
    this.cdr.markForCheck();
  }

  decodePayload(): void {
    if (this.destroyed || this.decoding || !this.decodeInput.trim()) return;
    const input = this.decodeInput.trim();
    const version = ++this.decodeVersion;
    this.decoding = true;
    this.decodeError = null;
    this.cdr.markForCheck();

    this.decodeSubscription = this.api.decodeProtocolPayload$(input).subscribe({
        next: (res) => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodedResults = res?.decoded || [];
          this.decoded = true;
          this.decoding = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodeError = 'Not available right now.';
          this.decoding = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    ++this.decodeVersion;
    this.decodeSubscription?.unsubscribe();
    for (const sub of this.subs) {
      sub.unsubscribe();
    }
  }
}
