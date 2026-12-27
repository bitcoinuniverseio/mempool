import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Inject, Input, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, concatMap, from, reduce } from 'rxjs';
import { ApiService } from '@app/services/api.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SendDraft, SendFee, SendPayment, SendTarget, asCoins, coinMissing, feeOf, readDraft } from './send-preview';

const MAX_FILE = 1_000_000;
const SHOWN = 4;
/** The server answers for at most this many coins at a time. */
const COINS_A_TIME = 100;

/** Who gets the money, before it is sent. Drawn on this device; only the fee button asks our server. */
@Component({
  selector: 'app-send-preview',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section *ngIf="draft.kind === 'empty'" class="start">
      <svg *ngIf="checking" viewBox="0 0 300 84" aria-hidden="true">
        <path d="M52 10h28l14 14v50H52zM80 10v14h14" /><path class="lit" d="m63 50 8 8 13-15" />
        <path class="dots" d="M112 42h56" /><path class="lit" d="M222 10l28 10v20c0 17-11 28-28 35-17-7-28-18-28-35V20z" /><path d="m210 42 9 9 16-18" />
      </svg>
      <svg *ngIf="!checking" viewBox="0 0 300 84" aria-hidden="true">
        <path d="M22 10h28l14 14v50H22zM50 10v14h14" /><path class="lit" d="m33 50 8 8 13-15" />
        <path class="dots" d="M80 42h34M186 42h34" /><path class="lit" d="m128 44 44-22-15 40-11-14zM146 48l26-26" />
        <path d="m252 18 24 12v26l-24 12-24-12V30zM228 30l24 12 24-12M252 42v26" />
      </svg>
      <div *ngIf="!checking" class="steps" aria-hidden="true"><b i18n="@@mempool.send.step-signed">Signed file</b><b i18n="@@mempool.send.step-send">Send</b><b i18n="@@mempool.send.step-block">In a block</b></div>
      <label class="btn btn-outline-primary pick"><span i18n="@@mempool.ark.pick">Choose file</span><input class="visually-hidden" type="file" accept=".txn,.txt,.hex,.tx,text/plain,application/octet-stream" (change)="open($event)"></label>
      <p *ngIf="fileProblem" class="stop" role="alert">{{ fileProblem }}</p>
    </section>

    <section *ngIf="draft.kind === 'unsigned'" class="say" role="status">
      <strong i18n="@@mempool.send.unsigned">Not signed yet</strong>
      <p i18n="@@mempool.send.unsigned-text">Open it in your wallet, sign it, then bring back the finished file.</p>
      <a *ngIf="draft.file" class="btn btn-outline-primary" [routerLink]="'/tools/psbt' | relativeUrl" i18n="@@mempool.send.see-inside">See what is inside</a>
    </section>

    <section *ngIf="draft.kind === 'unreadable'" class="say" role="status">
      <strong i18n="@@mempool.send.unreadable">We cannot read this</strong>
      <p i18n="@@mempool.send.unreadable-text">Copy the whole signed payment from your wallet and paste it again.</p>
    </section>

    <section *ngIf="payment as pay" class="flow" role="group" aria-label="This payment" i18n-aria-label="@@mempool.send.this-payment">
      <div class="from"><img src="/resources/universe/chains/bitcoin.svg" alt="" width="48" height="48"><b>{{ asCoins(pay.total) }} <small>{{ unit }}</small></b></div>
      <svg class="arrow" viewBox="0 0 40 40" aria-hidden="true"><path d="M6 20h26M22 10l10 10-10 10" /></svg>
      <ul>
        <li *ngFor="let to of shown; trackBy: byIndex">
          <b *ngIf="!to.data || to.sats">{{ asCoins(to.sats) }} <small>{{ unit }}</small></b>
          <span *ngIf="to.address as address; else other" class="address">{{ address.slice(0, -8) }}<mark>{{ address.slice(-8) }}</mark></span>
          <ng-template #other><span>{{ to.data ? words.data : words.script }}</span></ng-template>
        </li>
        <li *ngIf="pay.targets.length > shown.length" class="all"><button type="button" class="btn btn-link" (click)="all = true">{{ more(pay.targets.length - shown.length) }}</button></li>
      </ul>
      <p *ngIf="pay.bare" class="hint" i18n="@@mempool.send.bare">Not every coin carries a signature. Some need none.</p>
      <p *ngIf="people > 1" class="hint" i18n="@@mempool.send.change">One of these can be your own change.</p>
      <div class="fee" aria-live="polite">
        <ng-container [ngSwitch]="feeState">
          <button *ngSwitchCase="'ask'" type="button" class="btn btn-outline-primary" (click)="askFee(pay)" i18n="@@mempool.send.show-fee">Show the fee</button>
          <span *ngSwitchCase="'busy'" i18n="@@mempool.send.fee-busy">Looking up the fee</span>
          <ng-container *ngSwitchCase="'known'"><span i18n="@@mempool.send.fee">Fee</span><b>{{ asCoins(fee!.sats) }} <small>{{ unit }}</small></b><span class="rate">{{ fee!.rate }} sat/vB</span></ng-container>
          <ng-container *ngSwitchDefault><span *ngIf="feeState === 'spent'" i18n="@@mempool.send.fee-unknown">We could not find the fee. A coin may already be spent.</span><span *ngIf="feeState !== 'spent'" i18n="@@mempool.send.fee-none">We could not find the fee.</span><button type="button" class="btn btn-outline-primary" (click)="askFee(pay)" i18n="@@mempool.send.again">Try again</button></ng-container>
        </ng-container>
      </div>
      <p *ngIf="fee?.high" class="stop" role="alert" i18n="@@mempool.send.fee-high">This fee is high for this amount. Check it in your wallet first.</p>
    </section>
  `,
  styleUrls: ['./send-preview.component.scss'],
})
export class SendPreviewComponent implements OnDestroy {
  @Input() set hex(value: string | null | undefined) { this.text = value ?? ''; this.read(); }
  @Input() set network(value: string) { this.net = value ?? ''; this.read(); }
  /** On the page that only asks whether a payment would be accepted, nothing is sent. */
  @Input() checking = false;
  @Output() loaded = new EventEmitter<string>();

  readonly asCoins = asCoins;
  readonly words = {
    data: $localize`:@@mempool.send.data:A note on the chain`,
    script: $localize`:@@mempool.send.script:A script without an address`,
  };
  draft: SendDraft = { kind: 'empty' };
  all = false;
  fee: SendFee | null = null;
  feeState: 'ask' | 'busy' | 'known' | 'spent' | 'unknown' = 'ask';
  fileProblem = '';
  private text = '';
  private net = '';
  private asking?: Subscription;

  constructor(@Inject(ApiService) private api: ApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}

  get payment(): SendPayment | null { return this.draft.kind === 'payment' ? this.draft.payment : null; }
  get shown(): readonly SendTarget[] { const list = this.payment?.targets ?? []; return this.all || list.length <= SHOWN + 1 ? list : list.slice(0, SHOWN); }
  get people(): number { return this.payment?.targets.filter(to => !to.data).length ?? 0; }
  get unit(): string { return this.net ? 'tBTC' : 'BTC'; }
  more(count: number): string { return $localize`:@@mempool.send.more:Show ${count}:count: more`; }
  byIndex(index: number): number { return index; }

  private read(): void {
    this.asking?.unsubscribe();
    this.all = false; this.fee = null; this.feeState = 'ask';
    this.draft = readDraft(this.text, this.net);
  }

  askFee(payment: SendPayment): void {
    this.asking?.unsubscribe();
    this.feeState = 'busy';
    const groups: SendPayment['coins'][] = [];
    for (let i = 0; i < payment.coins.length; i += COINS_A_TIME) { groups.push(payment.coins.slice(i, i + COINS_A_TIME)); }
    this.asking = from(groups).pipe(
      concatMap(group => this.api.getPrevouts$([...group])),
      reduce((all, some) => all.concat(some), [] as unknown[]),
    ).subscribe({
      next: found => { this.fee = feeOf(payment, found); this.feeState = this.fee ? 'known' : coinMissing(payment, found) ? 'spent' : 'unknown'; this.cdr.markForCheck(); },
      error: () => { this.fee = null; this.feeState = 'unknown'; this.cdr.markForCheck(); },
    });
  }

  /** Wallets save a signed payment as text or as the bare bytes. Both open here. */
  async open(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) { return; }
    this.fileProblem = '';
    try {
      if (file.size > MAX_FILE) { throw new Error('size'); }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = new TextDecoder().decode(bytes).trim();
      const hex = /^[\x20-\x7e\s]+$/.test(text) ? text.replace(/\s+/g, '') : Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      if (!hex) { throw new Error('empty'); }
      this.loaded.emit(hex);
    } catch {
      this.fileProblem = $localize`:@@mempool.send.file-problem:We could not open this file.`;
    }
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void { this.asking?.unsubscribe(); }
}
