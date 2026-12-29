import {
  Component,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  OnDestroy,
  Inject,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { PAYJOIN_SAMPLE } from './payjoin-sample';
import { looksLikePsbt } from './psbt-text';
import type { PayjoinPicture } from './payjoin-picture';
import type { PaymentTarget } from '@app/universe/workbench/psbt-picture';
import { formatSats } from '@app/universe/workbench/psbt-summary';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  PayjoinApiService,
  PayjoinProposalAnalysisResult,
} from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payjoin-analyze',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl check">
      <header class="page-header mb-4">
        <h1 class="m-0" i18n="@@mempool.payjoin-check.title">Check a Payjoin</h1>
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 mt-3" aria-label="Payjoin pages" i18n-aria-label="@@mempool.payjoin-check.pages">
          <a class="nav-link" [routerLink]="'/payments/payjoin' | relativeUrl" i18n="@@mempool.payjoin-check.t-overview">Overview</a>
          <a class="nav-link active" aria-current="page" [routerLink]="'/payments/payjoin/analyze' | relativeUrl" i18n="@@mempool.common.check">Check</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/directory' | relativeUrl" i18n="@@mempool.payjoin-check.t-relays">Relays</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl" i18n="@@mempool.payjoin-check.t-wallets">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/playground' | relativeUrl" i18n="@@mempool.payjoin-check.t-try">Try it</a>
        </nav>
      </header>

      <form class="card p-3 p-sm-4 mb-4 bg-body-tertiary border" (ngSubmit)="analyze()">
        <div class="two">
          <div class="file">
            <label for="origPsbt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg><ng-container i18n="@@mempool.payjoin-check.yours">Your payment</ng-container></label>
            <textarea id="origPsbt" name="originalPsbt" rows="3" spellcheck="false" autocomplete="off" placeholder="Paste PSBT" i18n-placeholder="@@mempool.payjoin-check.paste" [(ngModel)]="originalPsbt" (ngModelChange)="edited()"></textarea>
            <label class="pick"><ng-container i18n="@@mempool.payjoin-check.file">Choose file</ng-container><input class="visually-hidden" type="file" accept=".psbt,.txt" (change)="take($event, 'originalPsbt')" /></label>
            <p class="bad" *ngIf="originalPsbt.trim() && !isPsbt(originalPsbt)" role="alert" i18n="@@mempool.payjoin-check.not-psbt">This is not a PSBT.</p>
          </div>
          <div class="file">
            <label for="propPsbt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg><ng-container i18n="@@mempool.payjoin-check.theirs">Their proposal</ng-container></label>
            <textarea id="propPsbt" name="proposalPsbt" rows="3" spellcheck="false" autocomplete="off" placeholder="Paste PSBT" i18n-placeholder="@@mempool.payjoin-check.paste" [(ngModel)]="proposalPsbt" (ngModelChange)="edited()"></textarea>
            <label class="pick"><ng-container i18n="@@mempool.payjoin-check.file">Choose file</ng-container><input class="visually-hidden" type="file" accept=".psbt,.txt" (change)="take($event, 'proposalPsbt')" /></label>
            <p class="bad" *ngIf="proposalPsbt.trim() && !isPsbt(proposalPsbt)" role="alert" i18n="@@mempool.payjoin-check.not-psbt">This is not a PSBT.</p>
          </div>
        </div>

        <details>
          <summary i18n="@@mempool.payjoin-check.options">Options</summary>
          <div class="options">
            <label for="payjoin-payment-index"><span i18n="@@mempool.payjoin-check.which-payment">Which one is the payment?</span>
              <select id="payjoin-payment-index" name="paymentIndex" [(ngModel)]="paymentIndex" (ngModelChange)="edited()">
                <option [ngValue]="null" i18n="@@mempool.payjoin-check.unsure">Not sure</option>
                <option *ngFor="let t of originalTargets" [ngValue]="t.index">{{ name(t) }}</option>
              </select></label>
            <label for="payjoin-fee-index"><span i18n="@@mempool.payjoin-check.which-fee">Which one may pay more fee?</span>
              <select id="payjoin-fee-index" name="feeIndex" [(ngModel)]="feeIndex" (ngModelChange)="edited()">
                <option [ngValue]="null" i18n="@@mempool.payjoin-check.none">None</option>
                <option *ngFor="let t of originalTargets" [ngValue]="t.index">{{ name(t) }}</option>
              </select></label>
            <label for="payjoin-fee-limit"><span i18n="@@mempool.payjoin-check.max-fee">Most extra fee (sats)</span><input id="payjoin-fee-limit" name="feeLimit" type="number" min="0" step="1" [(ngModel)]="feeLimit" (ngModelChange)="edited()" /></label>
            <label for="payjoin-min-feerate"><span i18n="@@mempool.payjoin-check.min-rate">Lowest fee rate (sat/vB)</span><input id="payjoin-min-feerate" name="minFeerate" type="number" min="0" [(ngModel)]="minFeerate" (ngModelChange)="edited()" /></label>
            <label class="tick" *ngIf="paymentIndex !== null"><input name="disableSubstitution" type="checkbox" [(ngModel)]="disableSubstitution" (ngModelChange)="edited()" /> <ng-container i18n="@@mempool.payjoin-check.keep">Keep the payment address and amount</ng-container></label>
            <label class="wide" for="payjoin-final-psbt"><span i18n="@@mempool.payjoin-check.signed">Signed by you</span><textarea id="payjoin-final-psbt" name="finalPsbt" rows="3" spellcheck="false" placeholder="Paste signed PSBT" i18n-placeholder="@@mempool.payjoin-check.paste-signed" [(ngModel)]="finalPsbt" (ngModelChange)="edited()"></textarea></label>
          </div>
        </details>

        <div class="go">
          <button type="submit" class="btn btn-primary" [disabled]="analyzing || !ready">{{ analyzing ? say.checking : say.check }}</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="!originalPsbt && !proposalPsbt" (click)="loadDemoPsbts()" i18n="@@mempool.payjoin-check.example">Try an example</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="originalPsbt || proposalPsbt" (click)="reset()" i18n="@@mempool.common.clear">Clear</button>
        </div>
        <p class="soft" i18n="@@mempool.payjoin-check.only-checks">Only checks. Nothing is signed or sent.</p>
      </form>

      <div *ngIf="errorMessage" class="card p-4 mb-4 bg-body-tertiary border" role="alert">
        <p class="m-0">{{ errorMessage }}</p>
        <button type="button" class="btn btn-outline-secondary mt-3" (click)="analyze()" i18n="@@mempool.common.retry">Retry</button>
      </div>

      <section *ngIf="openSignature" class="stop" role="alert">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20.500h20zM12 10v5M12 17.900v.100" /></svg>
        <div><h2 i18n="@@mempool.payjoin-check.stop">Do not sign this</h2><p i18n="@@mempool.payjoin-check.stop-text">They could take all the coins you put in.</p></div>
      </section>

      <section *ngIf="result as res" class="card p-3 p-sm-4 mb-4 bg-body-tertiary border" aria-live="polite">
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.payjoin-check.sample">Sample data</span>
        <div class="verdict" [class.ok]="verdict(res) === true" [class.no]="verdict(res) === false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path *ngIf="verdict(res) === true" d="m7.500 12.500 3 3 6-7" /><path *ngIf="verdict(res) === false" d="m8.500 8.500 7 7M15.500 8.500l-7 7" /><path *ngIf="verdict(res) === null" d="M12 7v6M12 16.500v.500" /></svg>
          <div>
            <h2>{{ verdict(res) === true ? say.good : verdict(res) === false ? say.bad : say.soFar }}</h2>
            <p>{{ isSample && res.chain_verified === false ? say.madeUp : reason(res) }}</p>
          </div>
        </div>
        <ul class="checks">
          <li *ngFor="let check of checks(res)" [class.ok]="check.state === true" [class.no]="check.state === false">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path *ngIf="check.state === true" d="m5 12.500 5 5 9-11" /><path *ngIf="check.state === false" d="M6 6l12 12M18 6 6 18" /><path *ngIf="check.state === null" d="M6 12h12" /></svg>
            <span>{{ check.name }}</span><strong>{{ check.state === true ? say.yes : check.state === false ? say.no : say.unchecked }}</strong>
          </li>
        </ul>
        <details [open]="verdict(res) === false && !reason(res)">
          <summary i18n="@@mempool.common.details">Details</summary>
          <ul class="plain">
            <li i18n="@@mempool.payjoin-check.added">Coins added: {{ res.inputs_added_by_receiver }}</li>
            <li *ngIf="res.receiver_contributed_sats !== null" i18n="@@mempool.payjoin-check.worth">Worth: {{ res.receiver_contributed_sats | number }} sats</li>
            <li *ngIf="res.fee_delta_sats !== null" i18n="@@mempool.payjoin-check.fee-change">Fee change: {{ res.fee_delta_sats >= 0 ? '+' : '' }}{{ res.fee_delta_sats | number }} sats</li>
            <li *ngIf="res.final_feerate_sats_vb != null" i18n="@@mempool.payjoin-check.fee-rate">Fee rate: {{ res.final_feerate_sats_vb | number: '1.0-3' }} sat/vB, {{ res.final_vsize | number }} vB</li>
            <li *ngFor="let h of res.heuristics_broken">{{ h }}</li>
            <li *ngFor="let msg of res.validation_messages">{{ msg }}</li>
          </ul>
        </details>
      </section>

      <section *ngIf="picture as pay" class="card p-3 p-sm-4 mb-4 bg-body-tertiary border">
        <h2><ng-container i18n="@@mempool.payjoin-check.does">What the proposal does</ng-container>&ngsp;<span *ngIf="isSample && !result" class="u-sample-badge" i18n="@@mempool.payjoin-check.sample">Sample data</span></h2>
        <div class="flow">
          <ul>
            <li *ngFor="let amount of pay.yours" class="coin"><img src="/resources/universe/chains/bitcoin.svg" width="32" height="32" alt=""><div><strong>{{ btc(amount) }}</strong><span i18n="@@mempool.payjoin-check.from-you">From you</span></div></li>
            <li *ngFor="let amount of pay.added" class="coin theirs"><img src="/resources/universe/chains/bitcoin.svg" width="32" height="32" alt=""><div><strong>{{ btc(amount) }}</strong><span i18n="@@mempool.payjoin-check.from-them">Added by them</span></div></li>
          </ul>
          <svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6" /></svg>
          <ul>
            <li *ngFor="let t of pay.targets" class="coin"><div><strong>{{ btc(t.amount) }}</strong><span *ngIf="t.before !== null" i18n="@@mempool.payjoin-check.was">Was {{ btc(t.before) }}</span><code>{{ t.address || (t.data ? say.data : say.noAddress) }}</code></div></li>
            <li class="coin fee"><div><strong>{{ btc(pay.fee) }}</strong><span><ng-container i18n="@@mempool.payjoin-check.fee">Fee</ng-container><ng-container *ngIf="pay.feeBefore !== null && pay.feeBefore !== pay.fee" i18n="@@mempool.payjoin-check.fee-was">, was {{ btc(pay.feeBefore) }}</ng-container></span></div></li>
          </ul>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .check { max-width: 960px; }
    .nav-link { align-items: center; border-radius: 0.375rem; color: inherit; display: inline-flex; min-height: 44px; padding: 0.4rem 0.8rem; }
    .nav-link.active { background-color: var(--u-brand); color: var(--u-brand-contrast); }
    h2 { font-size: 1.25rem; font-weight: 700; margin: 0; }
    svg { fill: none; flex: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 24px; }
    .two, .options { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
    .file { display: flex; flex-direction: column; min-width: 0; }
    .file > label:first-child { align-items: center; display: flex; font-size: 1.125rem; font-weight: 600; gap: 8px; margin: 0 0 8px; }
    .file > label svg { color: var(--u-brand); }
    textarea, select, input[type=number] { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; min-width: 0; padding: 8px 12px; width: 100%; }
    textarea { font-family: monospace; }
    textarea::placeholder { color: var(--u-text-muted); opacity: 1; }
    textarea:focus-visible, select:focus-visible, input:focus-visible, summary:focus-visible, button:focus-visible, .pick:focus-within { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .pick { align-items: center; align-self: flex-start; cursor: pointer; display: inline-flex; margin: 0; min-height: 44px; position: relative; text-decoration: underline; }
    .bad { color: var(--u-state-unavailable); margin: 0; }
    summary { align-items: center; cursor: pointer; display: inline-flex; min-height: 44px; text-decoration: underline; }
    .options { padding: 0.5rem 0 1rem; }
    .options label { display: flex; flex-direction: column; gap: 4px; margin: 0; }
    .options .wide { grid-column: 1 / -1; }
    .options .tick { align-items: center; flex-direction: row; gap: 8px; min-height: 48px; }
    .tick input { flex: none; height: 24px; width: 24px; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .btn { min-height: 48px; }
    .go .btn-primary { flex: 1 1 12rem; }
    .soft { color: var(--u-text-secondary); margin: 0.75rem 0 0; text-align: center; }
    .stop { align-items: center; background: var(--u-surface-raised); border: 3px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); display: flex; gap: 1rem; margin-bottom: 1.5rem; padding: 1.25rem; }
    .stop svg { color: var(--u-state-unavailable); height: 56px; width: 56px; }
    .stop h2 { font-size: 1.5rem; }
    .stop p { font-size: 1.125rem; margin: 4px 0 0; }
    .verdict { align-items: center; display: flex; gap: 1rem; margin: 0.5rem 0 1rem; }
    .verdict > svg { height: 56px; stroke-width: 1.6; width: 56px; }
    .verdict p { margin: 4px 0 0; }
    .ok > svg { color: var(--u-state-proven); }
    .no > svg { color: var(--u-state-unavailable); }
    ul { list-style: none; margin: 0; padding: 0; }
    .checks li { align-items: center; border-top: 1px solid var(--u-border-subtle, var(--u-border-strong)); display: flex; gap: 12px; min-height: 48px; }
    .checks span { flex: 1; }
    .plain li { overflow-wrap: anywhere; padding: 4px 0; }
    .flow { align-items: center; display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); margin-top: 1rem; }
    .flow ul { display: grid; gap: 0.75rem; min-width: 0; }
    .arrow { color: var(--u-brand); height: 40px; justify-self: center; width: 40px; }
    .coin { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: flex; gap: 12px; padding: 12px; }
    .coin div { display: flex; flex-direction: column; min-width: 0; }
    .coin.theirs { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .coin.fee { border-style: dashed; }
    .coin code { color: var(--u-text-secondary); font-size: 0.875rem; overflow-wrap: anywhere; }
    @media (max-width: 640px) { .flow { grid-template-columns: minmax(0, 1fr); } .arrow { transform: rotate(90deg); } }
  `],
})
export class PayjoinAnalyzeComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    checking: $localize`:@@mempool.payjoin-check.checking:Checking…`,
    good: $localize`:@@mempool.payjoin-check.good:Everything checks out`,
    bad: $localize`:@@mempool.payjoin-check.bad:Proposal failed checks`,
    soFar: $localize`:@@mempool.payjoin-check.so-far:No problem found so far`,
    madeUp: $localize`:@@mempool.payjoin-check.made-up:The example uses made-up coins, so Bitcoin does not have them.`,
    yes: $localize`:@@mempool.payjoin-check.yes:Yes`,
    no: $localize`:@@mempool.payjoin-check.no:No`,
    unchecked: $localize`:@@mempool.payjoin-check.unchecked:Not checked`,
    data: $localize`:@@mempool.payjoin-check.data:Stored data`,
    noAddress: $localize`:@@mempool.payjoin-check.no-address:No address`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  originalPsbt = '';
  proposalPsbt = '';
  paymentIndex: number | null = null;
  disableSubstitution = true;
  feeIndex: number | null = null;
  feeLimit: number | null = null;
  finalPsbt = '';
  minFeerate: number | null = null;
  analyzing = false;
  errorMessage: string | null = null;
  result: PayjoinProposalAnalysisResult | null = null;
  picture: PayjoinPicture | null = null;
  /** Read from the files in this browser, so it warns whatever the server says. */
  openSignature = false;
  originalTargets: readonly PaymentTarget[] = [];
  readonly isPsbt = looksLikePsbt;
  private drawn = '';
  private pending?: Subscription;
  private generation = 0;
  private networkSubscription: Subscription;

  edited(): void {
    this.generation++;
    this.pending?.unsubscribe();
    this.pending = undefined;
    this.result = null;
    this.errorMessage = null;
    this.analyzing = false;
    this.draw();
  }

  /** The drawing only depends on the two files, so typing elsewhere keeps it. */
  private draw(): void {
    const network = this.state?.network || '';
    const key = [network, this.originalPsbt, this.proposalPsbt].join('|');
    if (key === this.drawn) { return; }
    this.drawn = key;
    this.originalTargets = [];
    this.picture = null;
    this.openSignature = false;
    if (!looksLikePsbt(this.originalPsbt)) { return; }
    // Loaded when there is something to draw, so opening the page stays light.
    import('./payjoin-picture').then(({ asksForOpenSignature, drawPayjoin, readTargets }) => {
      if (this.drawn !== key) { return; }
      this.openSignature = asksForOpenSignature(this.originalPsbt, this.proposalPsbt);
      this.originalTargets = readTargets(this.originalPsbt, network);
      this.picture = drawPayjoin(this.originalPsbt, this.proposalPsbt, network);
      const gone = (index: number | null): boolean => index !== null && index >= this.originalTargets.length;
      if (gone(this.paymentIndex)) { this.paymentIndex = null; }
      if (gone(this.feeIndex)) { this.feeIndex = null; }
      this.cd.markForCheck();
    }).catch(() => { /* The check itself does not need the drawing. */ });
  }

  get ready(): boolean {
    return looksLikePsbt(this.originalPsbt) && looksLikePsbt(this.proposalPsbt)
      && (!(this.finalPsbt || '').trim() || looksLikePsbt(this.finalPsbt));
  }

  btc(amount: bigint | null): string { return amount === null ? $localize`:@@mempool.payjoin-check.amount-unknown:Amount unknown` : (formatSats(amount).replace(/\.?0+$/, '') || '0') + ' BTC'; }

  name(target: PaymentTarget): string {
    const where = target.address ? target.address.slice(0, 8) + '…' + target.address.slice(-4) : this.say.noAddress;
    return $localize`:@@mempool.payjoin-check.pays-to:${this.btc(target.amount)}:amount: to ${where}:where:`;
  }

  /** Never better than what this browser saw for itself. */
  verdict(res: PayjoinProposalAnalysisResult): boolean | null {
    return this.openSignature || res.is_valid === false ? false : res.is_valid === true ? true : null;
  }

  /** Each check on its own. Only an explicit answer counts as yes or no. */
  checks(res: PayjoinProposalAnalysisResult): { name: string; state: boolean | null }[] {
    const known = (value: boolean | null | undefined): boolean | null => value === true ? true : value === false ? false : null;
    const parts = [known(res.structural_checks_passed), this.openSignature ? false : known(res.psbt_envelope_checks_passed)];
    return [
      { name: $localize`:@@mempool.payjoin-check.c-kept:Keeps your payment as it was`, state: parts.includes(false) ? false : parts.includes(null) ? null : true },
      { name: $localize`:@@mempool.payjoin-check.c-signatures:Signatures are right`, state: known(res.signatures_verified) },
      { name: $localize`:@@mempool.payjoin-check.c-coins:Coins are there to spend`, state: known(res.chain_verified) },
      { name: $localize`:@@mempool.payjoin-check.c-signed:Signed by you`, state: known(res.final_signatures_verified) },
      { name: $localize`:@@mempool.payjoin-check.c-accept:Bitcoin would accept it`, state: known(res.node_policy_accepted) },
    ];
  }

  reason(res: PayjoinProposalAnalysisResult): string {
    // The server's own words for a trap are more exact than ours.
    const warning = (res.validation_messages || []).find(message => /^Do not (sign|send)/.test(message));
    if (warning) { return warning; }
    if (this.openSignature) { return $localize`:@@mempool.payjoin-check.r-open:It asks for a signature that leaves the payment open. Do not sign it.`; }
    if (res.is_valid === true) { return $localize`:@@mempool.payjoin-check.r-ready:Your wallet can send it.`; }
    if (res.is_valid === null) {
      return res.signatures_verified === true && res.chain_verified === true && !(this.finalPsbt || '').trim()
        ? $localize`:@@mempool.payjoin-check.r-sign:Sign it in your wallet, then add the signed file in Options.`
        : $localize`:@@mempool.payjoin-check.r-some:Some checks could not run yet.`;
    }
    const failed = this.checks(res).findIndex(check => check.state === false);
    return [$localize`:@@mempool.payjoin-check.r-changes:It changes something in your payment. Do not sign it.`, $localize`:@@mempool.payjoin-check.r-signature:A signature is wrong. Do not sign it.`, $localize`:@@mempool.payjoin-check.r-coin:A coin is spent or does not exist. Do not sign it.`,
      $localize`:@@mempool.payjoin-check.r-file:Your signed file is not right. Do not send it.`, $localize`:@@mempool.payjoin-check.r-refused:Bitcoin would not accept it.`][failed] ?? '';
  }

  /** Wallets save PSBTs as binary files; pasted ones are text. */
  async take(event: Event, field: 'originalPsbt' | 'proposalPsbt'): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || file.size > 2_000_000) { return; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = '';
    for (const byte of bytes) { text += String.fromCharCode(byte); }
    this[field] = text.startsWith('psbt\xff') ? btoa(text) : text.trim();
    this.edited();
    this.cd.markForCheck();
  }

  reset(): void {
    this.originalPsbt = this.proposalPsbt = this.finalPsbt = '';
    this.paymentIndex = this.feeIndex = this.feeLimit = this.minFeerate = null;
    this.disableSubstitution = true;
    this.edited();
  }
  ngOnDestroy(): void {
    this.edited();
    this.networkSubscription.unsubscribe();
  }

  constructor(
    @Inject(PayjoinApiService) private api: PayjoinApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef,
    @Inject(StateService) private state: StateService
  ) {
    this.networkSubscription = state.networkChanged$.subscribe(() => {
      this.edited();
      this.cd.markForCheck();
    });
  }

  get isSample(): boolean {
    return (this.originalPsbt || '').trim() === PAYJOIN_SAMPLE.original_psbt
      && (this.proposalPsbt || '').trim() === PAYJOIN_SAMPLE.proposal_psbt
      && !(this.finalPsbt || '').trim();
  }

  loadDemoPsbts(): void {
    this.originalPsbt = PAYJOIN_SAMPLE.original_psbt;
    this.proposalPsbt = PAYJOIN_SAMPLE.proposal_psbt;
    this.paymentIndex = 0;
    this.disableSubstitution = true;
    this.feeIndex = null;
    this.feeLimit = null;
    this.finalPsbt = '';
    this.minFeerate = null;
    this.analyze();
  }

  analyze(): void {
    this.edited();
    if (!this.originalPsbt || !this.proposalPsbt) return;
    const generation = this.generation;
    this.analyzing = true;
    this.errorMessage = null;
    this.result = null;

    const policy = {
      ...(this.paymentIndex !== null
        ? {
            payment_output_index: this.paymentIndex,
            disable_output_substitution: this.disableSubstitution,
          }
        : {}),
      ...(this.feeIndex !== null
        ? { additional_fee_output_index: this.feeIndex }
        : {}),
      ...(this.feeLimit !== null
        ? { max_additional_fee_contribution: this.feeLimit }
        : {}),
      ...(this.finalPsbt.trim()
        ? { final_signed_psbt: this.finalPsbt.trim() }
        : {}),
      ...(this.minFeerate !== null ? { min_feerate: this.minFeerate } : {}),
    };
    this.pending = this.api
      .analyzeProposal$(
        this.originalPsbt.trim(),
        this.proposalPsbt.trim(),
        policy
      )
      .subscribe({
        next: (res) => {
          if (generation !== this.generation) return;
          this.result = res;
          this.analyzing = false;
          this.cd.markForCheck();
        },
        error: (err) => {
          if (generation !== this.generation) return;
          this.errorMessage = err?.status === 400
            ? $localize`:@@mempool.payjoin-check.e-files:These files could not be read. Check that both are complete.`
            : $localize`:@@mempool.payjoin-check.e-off:The check is not available right now.`;
          this.analyzing = false;
          this.cd.markForCheck();
        },
      });
  }
}
