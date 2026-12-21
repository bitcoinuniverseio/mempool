import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { Transaction } from '@interfaces/electrs.interface';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { TxArt, shortRuneName } from '@app/universe/art/onchain-art.service';
import { resolveTransactionFeeEvidence, TransactionFeeKind } from '@app/universe/transaction-fee-integrity';

/** What an asset transaction does, shown before its BTC amount. */
export interface TxLead {
  readonly kicker: string;
  readonly title: string;
  readonly logo: { readonly src: string; readonly tile: 'light' | 'dark' };
  readonly link: readonly string[] | null;
  /** The whole name when the title shortens it. */
  readonly full?: string | null;
}

const LEAD_PROTOCOLS: Readonly<Record<string, string>> = { brc20: 'BRC-20', tap: 'TAP', bitmap: 'Bitmap', names: 'Name' };
const LEAD_KINDS: Readonly<Record<string, string>> = {
  image: 'Image', delegate: 'Image', html: 'Web page', audio: 'Audio', video: 'Video', text: 'Text', json: 'Data',
};

/** 1202854917.5 reads as 1,202,854,917.5; anything that is not a plain number stays as it is. */
export function groupDigits(amount: string | null | undefined): string {
  if (!amount) {return '';}
  const match = /^(\d+)(\.\d+)?$/.exec(amount.trim());
  return match ? match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (match[2] || '') : amount;
}

/** The lead for a transaction's decoded art: a rune, a token operation or the inscribed piece. */
export function txLeadOf(art: TxArt | null | undefined): TxLead | null {
  if (!art) {return null;}
  const first = art.inscriptions[0] || null;
  const picture = art.inscriptions.find(i => i.kind === 'image' || i.kind === 'delegate') || null;
  const fallback = { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark' as const };
  const count = art.inscriptions.length;
  const rune = art.rune;
  if (rune && (rune.kind === 'etch' || rune.kind === 'mint')) {
    const id = rune.mint || rune.id || null;
    return {
      kicker: rune.kind === 'etch' ? 'New rune' : 'Rune mint',
      title: [rune.symbol, rune.name ? shortRuneName(rune.name) : (id ? `Rune ${id}` : 'Rune')].filter(Boolean).join(' '),
      full: rune.name || null,
      logo: protocolLogo('runes') || fallback,
      link: id ? ['/rune', id] : null,
    };
  }
  const op = art.inscriptions.find(i => !!i.protocol && (!!i.tick || !!i.label));
  if (op && op.protocol) {
    const verb = op.op ? op.op.charAt(0).toUpperCase() + op.op.slice(1) : '';
    return {
      kicker: LEAD_PROTOCOLS[op.protocol] || 'Token',
      title: [verb, groupDigits(op.amt), op.tick || op.label].filter(Boolean).join(' '),
      logo: protocolLogo(op.protocol) || fallback,
      link: ['/inscription', op.id],
    };
  }
  if (first) {
    const lead = picture || first;
    return {
      kicker: count > 1 ? `${count} inscriptions` : 'Inscription',
      title: LEAD_KINDS[lead.kind] || 'Inscription',
      logo: protocolLogo('ordinals') || fallback,
      link: ['/inscription', lead.id],
    };
  }
  return null;
}

export interface DeterministicTxExplanation {
  headline: string;
  /** Short facts for the visual card: amount, status and counts. */
  amountBtc: string | null;
  kind: 'reward' | 'confirmed' | 'pending';
  inputs: number | null;
  outputs: number | null;
  feeKind: TransactionFeeKind;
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

  const feeEvidence = resolveTransactionFeeEvidence(tx);
  const isCoinbase = feeEvidence.kind === 'coinbase';
  const inputCount = Array.isArray(tx.vin) ? tx.vin.length : null;
  const outputCount = Array.isArray(tx.vout) ? tx.vout.length : null;
  const totalOutBtc =
    feeEvidence.hasCompleteOutputs && feeEvidence.totalOutputSats !== null
      ? formatSatsToBtcString(Number(feeEvidence.totalOutputSats))
      : null;

  const scriptTypes = Array.from(new Set((Array.isArray(tx.vout) ? tx.vout : [])
    .map((o) => formatScriptTypeLabel(o?.scriptpubkey_type))
    .filter(Boolean)));
  const opReturnCount = (Array.isArray(tx.vout) ? tx.vout : []).filter((o) => o?.scriptpubkey_type === 'op_return').length;
  const signalsRbf = !isCoinbase && (Array.isArray(tx.vin) ? tx.vin : []).some((v) => typeof v.sequence === 'number' && v.sequence < 0xfffffffe);

  const vsize = tx.weight ? Math.ceil(tx.weight / 4) : (tx.size || 0);
  const feeRate =
    (feeEvidence.kind === 'known' || feeEvidence.kind === 'zero') &&
    feeEvidence.feeSats !== null &&
    vsize > 0
      ? Number((feeEvidence.feeSats / vsize).toFixed(2))
      : null;

  const amountLabel = totalOutBtc !== null ? `${totalOutBtc} BTC` : 'an unverified BTC amount';
  const inLabel = inputCount !== null ? `${inputCount} ${inputCount === 1 ? 'source' : 'sources'}` : 'unknown inputs';
  const outLabel = outputCount !== null ? `${outputCount} ${outputCount === 1 ? 'destination' : 'destinations'}` : 'unknown outputs';

  const headline = isCoinbase
    ? `New coins: a block reward of ${amountLabel}.`
    : confirmed
      ? `Moved ${amountLabel} from ${inLabel} to ${outLabel}. Confirmed.`
      : `Moving ${amountLabel} from ${inLabel} to ${outLabel}. Waiting for a block.`;

  const bullets: string[] = [];

  if (confirmed && typeof blockHeight === 'number') {
    const confPart = confirmations !== null ? ` (${confirmations.toLocaleString()} ${confirmations === 1 ? 'confirmation' : 'confirmations'} as of block ${chainTipHeight?.toLocaleString()})` : '';
    bullets.push(`Settlement: confirmed in block ${blockHeight.toLocaleString()}${confPart}.`);
  } else {
    bullets.push(`Settlement: pending in the mempool (${signalsRbf ? 'signals opt-in RBF' : 'does not signal BIP-125 RBF'}).`);
  }

  if ((feeEvidence.kind === 'known' || feeEvidence.kind === 'zero') && feeEvidence.feeSats !== null && feeRate !== null) {
    let feeContext = '';
    if (!confirmed && typeof fastestFee === 'number' && fastestFee > 0) {
      if (feeRate >= fastestFee) {
        feeContext = ` (at or above the current next-block estimate of ${fastestFee} sat/vB)`;
      } else {
        feeContext = ` (below the current next-block estimate of ${fastestFee} sat/vB)`;
      }
    }
    bullets.push(`Fee: ${feeEvidence.feeSats.toLocaleString()} sats (${feeRate} sat/vB across ${vsize.toLocaleString()} vB)${feeContext}.`);
  } else if (feeEvidence.kind === 'unknown') {
    bullets.push('Fee: unknown (missing verified input values or fee field).');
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
    feeKind: feeEvidence.kind,
    feeSats: feeEvidence.feeSats,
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
    .txh-art {
      flex: none; width: 52px; height: 52px; border-radius: var(--u-radius-md); overflow: hidden;
      background: var(--u-surface-sunken, var(--u-surface)); box-shadow: 0 0 0 1px var(--u-border);
      transition: transform 0.15s ease;
    }
    .txh-art:hover { transform: scale(1.04); }
    .txh-art.no-link { pointer-events: none; }
    .txh-art img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .txh-kicker {
      display: flex; align-items: center; gap: 0.35rem; margin: 0 0 0.15rem;
      font-size: var(--u-text-xs); font-weight: var(--u-weight-semibold); color: var(--u-text-secondary);
      text-transform: uppercase; letter-spacing: 0.06em;
    }
    .txh-title {
      font-size: clamp(1.15rem, 4vw, 1.6rem);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; overflow-wrap: normal;
    }
    .txh-status { white-space: nowrap; }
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
    .txh-fact svg, .txh-fact > img { flex: none; color: var(--u-brand); }
    .txh-facts.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .txh-fact b { display: block; font-size: var(--u-text-base); color: var(--u-text-primary); font-variant-numeric: tabular-nums; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .txh-fact span { display: block; font-size: var(--u-text-2xs); color: var(--u-text-secondary); line-height: 1.2; }
    .txh-fact > div { min-width: 0; }
    /* Wide screens size each fact to its content, so three short numbers read
       as one compact row instead of three mostly empty bars. */
    @media (min-width: 768px) {
      .txh-facts { grid-template-columns: repeat(3, minmax(9rem, max-content)); gap: 0.625rem; }
      .txh-facts.four { grid-template-columns: repeat(4, minmax(7.5rem, max-content)); }
      .txh-fact { padding: 0.6rem 1rem 0.6rem 0.8rem; }
      .txh-fact b { font-size: var(--u-text-lg); }
    }
    @media (max-width: 480px) {
      .txh-facts { gap: 0.375rem; }
      .txh-fact { padding: 0.5rem 0.6rem; }
      .txh-fact svg, .txh-fact > img { display: none; }
    }
  `],
  template: `
    <section class="txh" *ngIf="explanation as exp" [attr.aria-label]="exp.headline">
      <div class="txh-top">
        <a *ngIf="lead as l; else coin" class="txh-art" [routerLink]="l.link" [class.no-link]="!l.link" [attr.aria-label]="l.kicker + ': ' + l.title">
          <img [src]="l.logo.src" [ngClass]="'u-logo-tile-' + l.logo.tile" alt="" width="52" height="52">
        </a>
        <ng-template #coin><img class="txh-coin" src="/resources/universe/chains/bitcoin.svg" alt="" width="44" height="44"></ng-template>
        <div class="txh-main">
          <ng-container *ngIf="lead as l; else amountLead">
            <p class="txh-kicker">{{ l.kicker }}</p>
            <p class="txh-amount txh-title" [attr.title]="l.full || l.title">{{ l.title }}</p>
          </ng-container>
          <ng-template #amountLead><p class="txh-amount">{{ exp.amountBtc !== null ? exp.amountBtc : 'Unknown' }}<small *ngIf="exp.amountBtc !== null">BTC</small></p></ng-template>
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
      <div class="txh-facts" [class.four]="!!lead">
        <div class="txh-fact" *ngIf="lead">
          <img src="/resources/universe/chains/bitcoin.svg" alt="" width="18" height="18">
          <div><b>{{ exp.amountBtc !== null ? exp.amountBtc : 'Unknown' }}</b><span>BTC</span></div>
        </div>
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l7 7-7 7"/><path d="M3 12h18"/></svg>
          <div><b>{{ exp.kind === 'reward' ? 'Miner' : (exp.inputs !== null ? (exp.inputs | number) : 'Unknown') }}</b><span>From</span></div>
        </div>
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M4 12h16M4 18h10"/></svg>
          <div><b>{{ exp.outputs !== null ? (exp.outputs | number) : 'Unknown' }}</b><span>To</span></div>
        </div>
        <div class="txh-fact">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <div>
            <b>{{ exp.feeKind === 'coinbase' ? 'None' : exp.feeKind === 'unknown' ? 'Unknown' : exp.feeKind === 'zero' ? '0' : (exp.feeRate !== null ? (exp.feeRate | number:'1.0-2') : 'Unknown') }}</b>
            <span>{{ exp.feeKind === 'coinbase' || exp.feeKind === 'unknown' ? 'Fee' : 'Fee, sat/vB' }}</span>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class TxExplainerComponent {
  @Input() tx: Transaction | null | undefined;
  @Input() chainTipHeight?: number | null;
  @Input() fastestFee?: number | null;
  /** The transaction's decoded inscriptions and runestone, when it carries any. */
  @Input() set art(value: TxArt | null | undefined) {
    this.lead = txLeadOf(value);
  }

  lead: TxLead | null = null;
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
