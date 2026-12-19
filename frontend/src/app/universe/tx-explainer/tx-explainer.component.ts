import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { Transaction } from '@interfaces/electrs.interface';

export interface DeterministicTxExplanation {
  headline: string;
  /** Short facts for the visual card: amount, status and counts. */
  amountBtc: string;
  kind: 'reward' | 'confirmed' | 'pending';
  inputs: number;
  outputs: number;
  feeSats: number | null;
  feeRate: number | null;
  blockHeight: number | null;
  bullets: string[];
  evidenceNote: string;
  plainText: string;
}

/**
 * Deterministic, evidence-grounded plain-English transaction summary.
 * Uses only exact observed transaction fields and latest chain/fee readings.
 * Performs no LLM inference and never guesses wallet ownership.
 */
export function buildDeterministicTxExplanation(
  tx: Transaction | null | undefined,
  chainTipHeight?: number | null,
  fastestFee?: number | null,
): DeterministicTxExplanation | null {
  if (!tx || !tx.txid) return null;

  const confirmed = !!tx.status?.confirmed;
  const blockHeight = tx.status?.block_height;
  const confirmations = confirmed && typeof blockHeight === 'number' && typeof chainTipHeight === 'number' && chainTipHeight >= blockHeight
    ? chainTipHeight - blockHeight + 1
    : null;

  const isCoinbase = Array.isArray(tx.vin) && tx.vin.length > 0 && tx.vin.every((v) => v.is_coinbase);
  const inputCount = Array.isArray(tx.vin) ? tx.vin.length : 0;
  const outputCount = Array.isArray(tx.vout) ? tx.vout.length : 0;
  const totalOutSats = (tx.vout || []).reduce((sum, out) => sum + (Number.isSafeInteger(out?.value) ? out.value : 0), 0);
  const totalOutBtc = formatSatsToBtcString(totalOutSats);

  const scriptTypes = Array.from(new Set((tx.vout || [])
    .map((o) => formatScriptTypeLabel(o?.scriptpubkey_type))
    .filter(Boolean)));
  const opReturnCount = (tx.vout || []).filter((o) => o?.scriptpubkey_type === 'op_return').length;
  const signalsRbf = !isCoinbase && (tx.vin || []).some((v) => typeof v.sequence === 'number' && v.sequence < 0xfffffffe);

  const vsize = tx.weight ? Math.ceil(tx.weight / 4) : (tx.size || 0);
  const feeRate = !isCoinbase && typeof tx.fee === 'number' && vsize > 0
    ? Number((tx.fee / vsize).toFixed(2))
    : null;

  const headline = isCoinbase
    ? `New coins: a block reward of ${totalOutBtc} BTC.`
    : confirmed
      ? `Moved ${totalOutBtc} BTC from ${inputCount} ${inputCount === 1 ? 'source' : 'sources'} to ${outputCount} ${outputCount === 1 ? 'destination' : 'destinations'}. Confirmed.`
      : `Moving ${totalOutBtc} BTC from ${inputCount} ${inputCount === 1 ? 'source' : 'sources'} to ${outputCount} ${outputCount === 1 ? 'destination' : 'destinations'}. Waiting for a block.`;

  const bullets: string[] = [];

  if (confirmed && typeof blockHeight === 'number') {
    const confPart = confirmations !== null ? ` (${confirmations.toLocaleString()} ${confirmations === 1 ? 'confirmation' : 'confirmations'} as of block ${chainTipHeight?.toLocaleString()})` : '';
    bullets.push(`Settlement: confirmed in block ${blockHeight.toLocaleString()}${confPart}.`);
  } else {
    bullets.push(`Settlement: pending in the mempool (${signalsRbf ? 'signals opt-in RBF' : 'does not signal BIP-125 RBF'}).`);
  }

  if (!isCoinbase && typeof tx.fee === 'number' && feeRate !== null) {
    let feeContext = '';
    if (!confirmed && typeof fastestFee === 'number' && fastestFee > 0) {
      if (feeRate >= fastestFee) {
        feeContext = ` (at or above the current next-block estimate of ${fastestFee} sat/vB)`;
      } else {
        feeContext = ` (below the current next-block estimate of ${fastestFee} sat/vB)`;
      }
    }
    bullets.push(`Fee: ${tx.fee.toLocaleString()} sats (${feeRate} sat/vB across ${vsize.toLocaleString()} vB)${feeContext}.`);
  }

  if (scriptTypes.length) {
    bullets.push(`Output script types: ${scriptTypes.join(', ')}.`);
  }

  if (opReturnCount > 0) {
    bullets.push(`Data carrier: includes ${opReturnCount} OP_RETURN ${opReturnCount === 1 ? 'output' : 'outputs'} (unspendable on-chain data).`);
  }

  const evidenceNote = confirmed && typeof blockHeight === 'number'
    ? `Derived deterministically from first-party Bitcoin transaction data at block ${blockHeight.toLocaleString()}. Protocol asset provenance is reported separately in the Assets section below.`
    : `Derived deterministically from live first-party mempool observation. Unconfirmed transactions can still be replaced or dropped before mining.`;

  const plainText = [headline, ...bullets.map((b) => `- ${b}`), evidenceNote].join('\n');
  return {
    headline, bullets, evidenceNote, plainText,
    amountBtc: totalOutBtc,
    kind: isCoinbase ? 'reward' : confirmed ? 'confirmed' : 'pending',
    inputs: inputCount,
    outputs: outputCount,
    feeSats: !isCoinbase && typeof tx.fee === 'number' ? tx.fee : null,
    feeRate,
    blockHeight: confirmed && typeof blockHeight === 'number' ? blockHeight : null,
  };
}

function formatSatsToBtcString(sats: number): string {
  const safe = Math.max(0, Math.trunc(Number.isFinite(sats) ? sats : 0));
  const s = String(safe).padStart(9, '0');
  const whole = s.slice(0, -8);
  const frac = s.slice(-8).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}

function formatScriptTypeLabel(raw?: string): string {
  switch (raw) {
    case 'v1_p2tr': return 'Taproot (P2TR)';
    case 'v0_p2wpkh': return 'Native SegWit (P2WPKH)';
    case 'v0_p2wsh': return 'Native SegWit Script (P2WSH)';
    case 'p2sh': return 'Script Hash (P2SH)';
    case 'p2pkh': return 'Legacy (P2PKH)';
    case 'op_return': return 'OP_RETURN';
    default: return raw || '';
  }
}

@Component({
  selector: 'app-universe-tx-explainer',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .txh {
      margin: 1rem 0 1.25rem;
      padding: 1.1rem 1.15rem;
      border: 1px solid var(--u-border);
      border-radius: var(--u-radius-lg);
      background:
        radial-gradient(120% 140% at 0% 0%, var(--u-brand-subtle), transparent 55%),
        var(--u-surface-raised);
      box-shadow: var(--u-shadow-md);
      animation: txh-in 0.35s ease both;
    }
    @keyframes txh-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .txh { animation: none; } }
    .txh-top { display: flex; align-items: center; gap: 0.85rem; }
    .txh-coin { flex: none; width: 44px; height: 44px; }
    .txh-main { flex: 1 1 auto; min-width: 0; }
    .txh-amount {
      margin: 0;
      font-size: clamp(1.5rem, 5vw, 2rem);
      font-weight: var(--u-weight-bold);
      letter-spacing: -0.02em;
      line-height: 1.1;
      color: var(--u-text-primary);
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }
    .txh-amount small { font-size: 0.55em; font-weight: var(--u-weight-semibold); color: var(--u-text-secondary); margin-left: 0.25em; }
    .txh-status {
      display: inline-flex; align-items: center; gap: 0.35rem;
      margin-top: 0.35rem;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      font-size: var(--u-text-xs);
      font-weight: var(--u-weight-semibold);
    }
    .txh-status.confirmed, .txh-status.reward {
      background: var(--u-state-proven-surface);
      color: var(--u-state-proven);
      border: 1px solid var(--u-state-proven-border);
    }
    .txh-status.pending {
      background: var(--u-brand-subtle);
      color: var(--u-brand);
      border: 1px solid var(--u-brand-border);
    }
    .txh-status.pending .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: txh-pulse 1.4s ease-in-out infinite; }
    @keyframes txh-pulse { 50% { opacity: 0.3; } }
    .txh-speed {
      display: inline-flex; align-items: center; gap: 0.35rem;
      margin-left: 0.5rem; padding: 0.3rem 0.75rem;
      border-radius: 999px; font-size: var(--u-text-sm); font-weight: 600;
      color: var(--u-brand-contrast); background: var(--u-brand);
      text-decoration: none; transition: transform 0.15s ease, background 0.15s ease;
    }
    .txh-speed:hover { background: var(--u-brand-hover); transform: translateY(-1px); color: var(--u-brand-contrast); }
    .txh-speed:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .txh-speed { transition: none; } }
    .txh-copy {
      flex: none; align-self: flex-start;
      display: inline-grid; place-items: center;
      width: 44px; height: 44px;
      border: 0; border-radius: 12px;
      background: transparent;
      color: var(--u-text-secondary);
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .txh-copy:hover, .txh-copy:focus-visible { background: var(--u-surface-hover); color: var(--u-brand); }
    .txh-facts {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
      margin-top: 1rem;
    }
    .txh-fact {
      display: flex; align-items: center; gap: 0.55rem;
      padding: 0.55rem 0.7rem;
      border-radius: var(--u-radius-md);
      background: var(--u-surface-sunken);
      min-width: 0;
    }
    .txh-fact svg { flex: none; color: var(--u-brand); }
    .txh-fact b { display: block; font-size: var(--u-text-base); color: var(--u-text-primary); font-variant-numeric: tabular-nums; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .txh-fact span { display: block; font-size: var(--u-text-2xs); color: var(--u-text-secondary); line-height: 1.2; }
    .txh-fact > div { min-width: 0; }
    /* Wide screens size each fact to its content, so three short numbers read
       as one compact row instead of three mostly empty bars. */
    @media (min-width: 768px) {
      .txh-facts { grid-template-columns: repeat(3, minmax(9rem, max-content)); gap: 0.625rem; }
      .txh-fact { padding: 0.6rem 1rem 0.6rem 0.8rem; }
      .txh-fact b { font-size: var(--u-text-lg); }
    }
    @media (max-width: 480px) {
      .txh-facts { gap: 0.375rem; }
      .txh-fact { padding: 0.5rem 0.6rem; }
      .txh-fact svg { display: none; }
    }
  `],
  template: `
    <section class="txh" *ngIf="explanation as exp" [attr.aria-label]="exp.headline">
      <div class="txh-top">
        <img class="txh-coin" src="/resources/universe/chains/bitcoin.svg" alt="" width="44" height="44">
        <div class="txh-main">
          <p class="txh-amount">{{ exp.amountBtc }}<small>BTC</small></p>
          <span class="txh-status" [ngClass]="exp.kind">
            <svg *ngIf="exp.kind !== 'pending'" aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
            <span *ngIf="exp.kind === 'pending'" class="dot" aria-hidden="true"></span>
            <ng-container *ngIf="exp.kind === 'reward'">New coins · block {{ exp.blockHeight | number }}</ng-container>
            <ng-container *ngIf="exp.kind === 'confirmed'">Confirmed · block {{ exp.blockHeight | number }}</ng-container>
            <ng-container *ngIf="exp.kind === 'pending'">Waiting for a block</ng-container>
          </span>
          <a *ngIf="exp.kind === 'pending' && tx?.txid" class="txh-speed" [routerLink]="['/tx' | relativeUrl, tx.txid, 'bump']">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>
            Speed up
          </a>
        </div>
        <button type="button" class="txh-copy" (click)="copy(exp.plainText)"
          [attr.aria-label]="copied ? 'Summary copied' : 'Copy summary'" [attr.title]="copied ? 'Copied' : 'Copy summary'">
          <svg *ngIf="!copied" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
          <svg *ngIf="copied" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
        </button>
      </div>
      <div class="txh-facts">
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l7 7-7 7"/><path d="M3 12h18"/></svg>
          <div><b>{{ exp.kind === 'reward' ? 'Miner' : (exp.inputs | number) }}</b><span>From</span></div>
        </div>
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M4 12h16M4 18h10"/></svg>
          <div><b>{{ exp.outputs | number }}</b><span>To</span></div>
        </div>
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <div><b>{{ exp.feeSats === null || !tx?.feePerVsize ? 'None' : (tx.feePerVsize | number:'1.0-2') }}</b><span>{{ exp.feeSats === null || !tx?.feePerVsize ? 'Fee' : 'Fee, sat/vB' }}</span></div>
        </div>
      </div>
    </section>
  `,
})
export class TxExplainerComponent {
  @Input() tx: Transaction | null | undefined;
  @Input() chainTipHeight?: number | null;
  @Input() fastestFee?: number | null;

  copied = false;

  get explanation(): DeterministicTxExplanation | null {
    return buildDeterministicTxExplanation(this.tx, this.chainTipHeight, this.fastestFee);
  }

  copy(text: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    this.copied = true;
  }
}
