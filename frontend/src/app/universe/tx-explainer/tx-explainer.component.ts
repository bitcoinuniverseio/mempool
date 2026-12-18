import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Transaction } from '@interfaces/electrs.interface';

export interface DeterministicTxExplanation {
  headline: string;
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
    ? `Coinbase block reward transaction creating ${totalOutBtc} BTC across ${outputCount} ${outputCount === 1 ? 'output' : 'outputs'}.`
    : confirmed
      ? `Confirmed Bitcoin transfer moving ${totalOutBtc} BTC from ${inputCount} ${inputCount === 1 ? 'input' : 'inputs'} to ${outputCount} ${outputCount === 1 ? 'output' : 'outputs'}.`
      : `Unconfirmed Bitcoin transaction in the mempool moving ${totalOutBtc} BTC across ${inputCount} ${inputCount === 1 ? 'input' : 'inputs'} and ${outputCount} ${outputCount === 1 ? 'output' : 'outputs'}.`;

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
  return { headline, bullets, evidenceNote, plainText };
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
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .tx-explainer-card {
      margin: 1rem 0;
      padding: 0.9rem 1rem;
      border: 1px solid var(--u-brand-border);
      border-radius: var(--u-radius-lg);
      background:
        linear-gradient(120deg, var(--u-brand-subtle), transparent 60%),
        var(--u-surface-raised);
    }
    .tx-explainer-head {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
    }
    .tx-explainer-spark {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--u-gradient-brand);
      color: var(--u-brand-contrast);
    }
    .tx-explainer-body { flex: 1 1 auto; min-width: 0; }
    .tx-explainer-kicker {
      display: block;
      font-size: var(--u-text-2xs);
      font-weight: var(--u-weight-semibold);
      letter-spacing: var(--u-eyebrow-tracking);
      text-transform: uppercase;
      color: var(--u-brand);
      margin-bottom: 2px;
    }
    .tx-explainer-copy {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--u-text-muted);
      cursor: pointer;
    }
    .tx-explainer-copy:hover, .tx-explainer-copy:focus-visible { background: var(--u-surface-hover); color: var(--u-brand); }
    .tx-explainer-title {
      font-size: var(--u-text-sm);
      font-weight: var(--u-weight-semibold);
      color: var(--u-text-primary);
      margin: 0;
    }
    .tx-explainer-headline {
      font-size: var(--u-text-base);
      color: var(--u-text-primary);
      margin: 0;
    }
    .tx-explainer-list {
      margin: 0 0 0.5rem;
      padding-left: 1.2rem;
      font-size: var(--u-text-sm);
      color: var(--u-text-secondary);
    }
    .tx-explainer-note {
      font-size: var(--u-text-xs);
      color: var(--u-text-secondary);
      margin: 0;
    }
  `],
  template: `
    <section class="tx-explainer-card" *ngIf="explanation as exp" aria-label="Plain-English transaction summary">
      <div class="tx-explainer-head">
        <span class="tx-explainer-spark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>
        </span>
        <div class="tx-explainer-body">
          <span class="tx-explainer-kicker">Summary</span>
          <p class="tx-explainer-headline">{{ exp.headline }}</p>
        </div>
        <button type="button" class="tx-explainer-copy" (click)="copy(exp.plainText)"
          [attr.aria-label]="copied ? 'Summary copied' : 'Copy summary'" [attr.title]="copied ? 'Copied' : 'Copy summary'">
          <svg *ngIf="!copied" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
          <svg *ngIf="copied" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
        </button>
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
