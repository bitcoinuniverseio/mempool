import { Component, ChangeDetectionStrategy, ChangeDetectorRef, Inject, OnDestroy } from '@angular/core';
import { Subscription, take, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { PayjoinApiService, PayjoinPlaygroundSession } from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const YOU = $localize`:@@mempool.pj-home.you:You`;
const SHOP = $localize`:@@mempool.pj-home.shop:Shop`;
interface Coin { who: string; btc: string; y: number }
interface Scene { name: string; ins: Coin[]; outs: Coin[]; seen: string; hidden: boolean; next: string }

/** Sats as bitcoin, without trailing zeros. */
export function inBtc(sats: number): string { return (sats / 1e8).toFixed(8).replace(/\.?0+$/, ''); }

/**
 * The payment as it stands after each step. The coins are made up from the amount:
 * you hold five times as much and the shop adds twice as much. Fees are left out.
 */
export function sceneFor(step: PayjoinPlaygroundSession['step'], sats: number): Scene {
  const you = { who: YOU, btc: inBtc(sats * 5) }, change = { who: YOU, btc: inBtc(sats * 4) };
  if (step === 'original_created') {
    return { name: $localize`:@@mempool.pj-try.you-prepare-the-payment:You prepare the payment`, ins: [{ ...you, y: 62 }], outs: [{ who: SHOP, btc: inBtc(sats), y: 28 }, { ...change, y: 96 }], seen: $localize`:@@mempool.pj-try.seen:Others could guess you pay ${inBtc(sats)}:n:`, hidden: false, next: $localize`:@@mempool.pj-try.next-the-shop-adds-a-coin:Next: the shop adds a coin` };
  }
  const joined = { ins: [{ ...you, y: 28 }, { who: SHOP, btc: inBtc(sats * 2), y: 96 }], outs: [{ who: SHOP, btc: inBtc(sats * 3), y: 28 }, { ...change, y: 96 }], seen: $localize`:@@mempool.pj-try.hidden:The ${inBtc(sats)}:n: shows up nowhere`, hidden: true };
  return step === 'proposal_generated' ? { ...joined, name: $localize`:@@mempool.pj-try.the-shop-adds-a-coin:The shop adds a coin`, next: $localize`:@@mempool.pj-try.next-sign-and-send:Next: sign and send` } : { ...joined, name: $localize`:@@mempool.pj-try.you-sign-and-it-is-sent:You sign, and it is sent`, next: '' };
}

@Component({
  selector: 'app-payjoin-playground',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl practice">
      <h1 i18n="@@mempool.pj-try.practice-a-payjoin">Practice a Payjoin</h1>
      <p class="lead-in" id="payjoin-wallet-prerequisites" i18n="@@mempool.pj-try.practice-only-no-real-payment-is-m">Practice only. No real payment is made.</p>
      <div *ngIf="errorMessage" class="wrong" role="alert">{{ errorMessage }}</div>

      <section *ngIf="!session" class="stage">
        <h2 id="how-much" i18n="@@mempool.pj-try.how-much-do-you-pay">How much do you pay?</h2>
        <div class="picks" role="group" aria-labelledby="how-much"><button *ngFor="let sats of amounts" type="button" [attr.aria-pressed]="sats === amountSats" (click)="amountSats = sats">{{ btc(sats) }} BTC</button></div>
        <button type="button" class="btn btn-primary" (click)="startSession()" [disabled]="starting">{{ starting ? say.starting : say.tStart }}</button>
      </section>

      <section *ngIf="session && scene as now" class="stage" [class.good]="now.hidden">
        <ol aria-hidden="true"><li *ngFor="let step of steps; let i = index" [class.done]="i <= at"></li></ol>
        <div aria-live="polite">
          <h2>{{ now.name }}</h2>
          <svg class="flow" viewBox="0 0 320 152" role="img" [attr.aria-label]="words">
            <path *ngFor="let coin of now.ins" class="way" [attr.d]="'M122 ' + (coin.y + 14) + 'C146 ' + (coin.y + 14) + ' 140 76 160 76'" />
            <path *ngFor="let coin of now.outs" class="way" [attr.d]="'M160 76C180 76 174 ' + (coin.y + 14) + ' 198 ' + (coin.y + 14)" />
            <g *ngFor="let coin of now.ins" [class.shop]="coin.who === shop"><rect x="2" [attr.y]="coin.y - 12" width="120" height="52" rx="10" /><image href="/resources/universe/chains/bitcoin.svg" x="12" [attr.y]="coin.y - 2" width="32" height="32" /><text x="52" [attr.y]="coin.y + 11">{{ coin.who }}</text><text class="much" x="52" [attr.y]="coin.y + 30">{{ coin.btc }}</text></g>
            <g *ngFor="let coin of now.outs" [class.shop]="coin.who === shop"><rect x="198" [attr.y]="coin.y - 12" width="120" height="52" rx="10" /><image href="/resources/universe/chains/bitcoin.svg" x="208" [attr.y]="coin.y - 2" width="32" height="32" /><text x="248" [attr.y]="coin.y + 11">{{ coin.who }}</text><text class="much" x="248" [attr.y]="coin.y + 30">{{ coin.btc }}</text></g>
          </svg>
          <p class="seen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" /><path *ngIf="now.hidden" d="M4 3l16 18" /></svg>{{ now.seen }}</p>
        </div>
        <button *ngIf="now.next" type="button" class="btn btn-primary" (click)="advanceSession()" [disabled]="advancing">{{ advancing ? say.oneMoment : now.next }}</button>
        <a *ngIf="!now.next" class="btn btn-primary" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl" i18n="@@mempool.pj-try.do-it-for-real-pick-a-wallet">Do it for real: pick a wallet</a>
        <button type="button" class="btn btn-outline-secondary" (click)="resetSession()" i18n="@@mempool.pj-try.start-over">Start over</button>
      </section>

      <p class="lead-in" i18n="@@mempool.pj-try.real-payjoins-need-two-compatible">Real Payjoins need two compatible wallets with funds. You cannot send one here.</p>
      <p class="back"><a [routerLink]="'/payments/payjoin' | relativeUrl" i18n="@@mempool.payjoin-relay.how">How Payjoin works</a></p>
    </div>
  `,
  styles: [`
    .practice { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding-bottom: 4rem; padding-top: 2rem; text-align: center; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0 0 .75rem; }
    .lead-in { font-size: 1.125rem; margin: .5rem 0 1.5rem; }
    .stage { background: var(--u-surface-raised); border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 1rem; margin-bottom: 1.5rem; padding: 1.5rem 1rem; }
    .stage.good { border-color: var(--u-brand); }
    .picks { display: grid; gap: .75rem; grid-template-columns: repeat(3, 1fr); }
    .picks button { background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-md); color: var(--u-text-primary); font-weight: 700; min-height: 64px; padding: .25rem; }
    .picks button[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .picks button:focus-visible, a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .btn { align-items: center; display: flex; justify-content: center; margin: 0; min-height: 52px; width: 100%; }
    .btn + .btn { margin-left: 0; }
    ol { display: grid; gap: .5rem; grid-template-columns: repeat(3, 1fr); list-style: none; margin: 0; padding: 0; }
    li { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: 999px; height: 12px; }
    li.done { background: var(--u-brand); border-color: var(--u-brand); }
    .flow { display: block; margin: 0 auto; max-width: 440px; width: 100%; }
    .flow rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 2; }
    .flow .shop rect { fill: var(--u-surface-inset); stroke: var(--u-text-secondary); }
    .way { fill: none; stroke: var(--u-text-secondary); stroke-width: 2; }
    text { fill: var(--u-text-primary); font-size: 14px; }
    .much { font-size: 16px; font-weight: 700; }
    .seen { align-items: center; display: flex; font-size: 1.125rem; font-weight: 600; gap: .5rem; justify-content: center; margin: .75rem 0 0; }
    .seen svg { fill: none; flex: none; height: 28px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 28px; }
    .wrong { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); margin-bottom: 1rem; padding: .75rem 1rem; }
    .back { margin: 0; }
    .back a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
  `],
})
export class PayjoinPlaygroundComponent implements OnDestroy {
  readonly shop = SHOP;
  /** Words the page switches between. */
  readonly say = {
    starting: $localize`:@@mempool.pj-try.starting:Starting…`,
    tStart: $localize`:@@mempool.ark.t-start:Start`,
    oneMoment: $localize`:@@mempool.pj-try.one-moment:One moment…`,
  };
  readonly amounts = [100_000, 1_000_000, 10_000_000];
  readonly steps = ['original_created', 'proposal_generated', 'signed_and_broadcast'] as const;
  readonly btc = inBtc;
  get scene(): Scene | null { return this.session && sceneFor(this.session.step, this.session.amount_sats); }
  get at(): number { return this.session ? this.steps.indexOf(this.session.step) : -1; }
  /** The drawing, for people who hear the page. */
  get words(): string {
    const say = (coins: Coin[]) => coins.map(coin => `${coin.who} ${coin.btc}`).join(' and '), now = this.scene;
    return now ? `In: ${say(now.ins)}. Out: ${say(now.outs)}.` : '';
  }
  amountSats = 1_000_000;
  starting = false;
  advancing = false;
  session: PayjoinPlaygroundSession | null = null;

  errorMessage: string | null = null;
  private pending?: Subscription;
  private generation = 0;
  private networkSubscription: Subscription;

  constructor(
    @Inject(PayjoinApiService) private api: PayjoinApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef,
    @Inject(StateService) state: StateService
  ) {
    this.networkSubscription = state.networkChanged$.subscribe(() => this.resetSession());
  }

  private cancelPending(): void {
    this.generation++;
    this.pending?.unsubscribe();
    this.pending = undefined;
    this.starting = false;
    this.advancing = false;
  }

  private validSession(value: PayjoinPlaygroundSession): boolean {
    return value?.simulated === true && value.original_txid === null && value.payjoin_txid === null &&
      typeof value.session_id === 'string' && value.session_id.length > 0 &&
      ['original_created', 'proposal_generated', 'signed_and_broadcast'].includes(value.step) &&
      Array.isArray(value.events_trace);
  }

  startSession(): void {
    if (this.starting || this.advancing) return;
    if (!Number.isSafeInteger(this.amountSats) || this.amountSats <= 0 || this.amountSats > 21e14) {
      this.errorMessage = $localize`:@@mempool.pj-try.enter-a-whole-number-of-sats:Enter a whole number of sats.`;
      return;
    }
    this.cancelPending();
    const generation = this.generation;
    this.errorMessage = null;
    this.starting = true;
    this.pending = this.api.createPlaygroundSession$(this.amountSats).pipe(take(1), timeout(15000)).subscribe({
      next: value => {
        if (generation !== this.generation) return;
        this.starting = false;
        if (this.validSession(value)) this.session = value;
        else this.errorMessage = $localize`:@@mempool.common.off:Not available right now.`;
        this.cd.markForCheck();
      },
      error: () => {
        if (generation !== this.generation) return;
        this.errorMessage = $localize`:@@mempool.common.off:Not available right now.`;
        this.starting = false;
        this.cd.markForCheck();
      },
    });
  }

  advanceSession(): void {
    if (!this.session || this.starting || this.advancing || this.session.step === 'signed_and_broadcast') return;
    this.cancelPending();
    const generation = this.generation, sessionId = this.session.session_id;
    this.errorMessage = null;
    this.advancing = true;
    this.pending = this.api.advancePlaygroundSession$(sessionId).pipe(take(1), timeout(15000)).subscribe({
      next: value => {
        if (generation !== this.generation) return;
        this.advancing = false;
        if (this.validSession(value) && value.session_id === sessionId) this.session = value;
        else this.errorMessage = $localize`:@@mempool.common.off:Not available right now.`;
        this.cd.markForCheck();
      },
      error: () => {
        if (generation !== this.generation) return;
        this.errorMessage = $localize`:@@mempool.common.off:Not available right now.`;
        this.advancing = false;
        this.cd.markForCheck();
      },
    });
  }

  resetSession(): void {
    this.cancelPending();
    this.session = null;
    this.errorMessage = null;
    this.cd.markForCheck();
  }

  ngOnDestroy(): void {
    this.cancelPending();
    this.networkSubscription.unsubscribe();
  }
}
