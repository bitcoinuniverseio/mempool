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
      padding: 1rem 1.15rem;
      border: 1px solid var(--u-border);
      border-radius: var(--u-radius-md);
      background: var(--u-surface-raised);
    }
    .tx-explainer-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
    }
    .tx-explainer-title {
      font-size: var(--u-text-sm);
      font-weight: var(--u-weight-semibold);
      color: var(--u-text-primary);
      margin: 0;
    }
    .tx-explainer-headline {
      font-size: var(--u-text-base);
      color: var(--u-text-primary);
      margin: 0 0 0.5rem;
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
        <h2 class="tx-explainer-title">Plain-English summary</h2>
        <button type="button" class="btn btn-sm btn-outline-secondary" (click)="copy(exp.plainText)">
          {{ copied ? 'Copied summary' : 'Copy summary' }}
        </button>
      </div>
      <p class="tx-explainer-headline">{{ exp.headline }}</p>
      <ul class="tx-explainer-list">
        <li *ngFor="let bullet of exp.bullets">{{ bullet }}</li>
      </ul>
      <p class="tx-explainer-note">{{ exp.evidenceNote }}</p>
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
