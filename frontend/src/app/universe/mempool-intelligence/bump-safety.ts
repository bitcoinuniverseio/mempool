import { Observable, catchError, from, map, mergeMap, of, reduce } from 'rxjs';
import { Transaction } from '@interfaces/electrs.interface';
import { OutpointBatchResponse, OutpointEnrichment, OutpointFreshnessRequest } from '@app/universe/universe.types';

/**
 * Whether speeding a transaction up can move an inscription, a rune or a
 * similar asset.
 *
 * The transaction is still unconfirmed, so no index has read its outputs. What
 * those outputs carry comes from two places: the coins it spends, which the
 * indexes can answer for, and what the transaction itself creates, which only
 * its own bytes can show. Both are looked at here.
 *
 * A gap never reads as plain. An index that is late, behind or silent, an
 * answer without freshness and a transaction that may create something all end
 * in `not-fully-checked`, and the reader decides.
 */

/**
 * Two blocks of delay are fine: an index that has not reached the block of a
 * coin says that it does not hold the coin, and that counts as open.
 */
const REQUEST: OutpointFreshnessRequest = { maxLagBlocks: 2 };
const BATCH = 50;
/** Coins past this many stay unanswered instead of loading the indexes. */
export const BUMP_SAFETY_INPUT_LIMIT = 200;

export type BumpSafetyTier = 'holds-asset' | 'not-fully-checked' | 'plain';

export type BumpSafetyGap =
  /** Not every coin it spends has an answer. */
  | 'input-unanswered'
  /** An index was late, behind or silent for a coin it spends. */
  | 'index-open'
  /** It has a data output, which can mint, move or name tokens. */
  | 'data-output'
  /** It reveals a script that can hold an inscription or an Atomical. */
  | 'script-reveal';

export interface BumpSafetyAsset {
  readonly outpoint: string;
  readonly protocolId: string;
  readonly assetId: string;
  readonly name: string;
  /** Raw units, as the index gives them. Null for a single object. */
  readonly quantityAtomic: string | null;
  readonly decimals: number | null;
}

export interface BumpSafety {
  readonly tier: BumpSafetyTier;
  readonly assets: readonly BumpSafetyAsset[];
  /**
   * True when a found asset sits on particular satoshis. Taking a fee from an
   * output shifts the satoshis behind it, so such an asset can change place.
   * Runes follow the outputs instead and stay where they are.
   */
  readonly boundToSats: boolean;
  readonly gaps: readonly BumpSafetyGap[];
  /** Protocols every input has a complete answer for. Nothing else is claimed. */
  readonly checkedProtocolIds: readonly string[];
}

const DATA_OUTPUT = /^6a/i;
/** OP_FALSE OP_IF, how an inscription or an Atomical opens in a script. */
const REVEAL = /^(?:[0-9a-f]{2})*?0063/i;
const FOLLOWS_OUTPUTS = new Set(['runes']);

/** The coins a transaction spends, in the form the output batch takes. */
export function spentOutpoints(tx: Transaction): string[] {
  return tx.vin.filter(vin => !vin.is_coinbase).map(vin => `${vin.txid}:${vin.vout}`);
}

/** The script a spend reveals, or null when it only shows keys and signatures. */
function revealedScript(vin: Transaction['vin'][number]): string | null {
  const witness = vin.witness ?? [];
  const type = vin.prevout?.scriptpubkey_type;
  if (type === 'v1_p2tr') {
    const items = witness.length > 1 && /^50/.test(witness[witness.length - 1]) ? witness.slice(0, -1) : witness;
    return items.length > 1 ? items[items.length - 2] : null;
  }
  if (type === 'v0_p2wsh' || (type === 'p2sh' && witness.length > 2)) { return witness[witness.length - 1] ?? null; }
  return null;
}

/** True when an input is signed through a script and not by one key alone. */
export function spendsThroughScript(vin: Transaction['vin'][number]): boolean {
  return revealedScript(vin) !== null;
}

export function judgeBumpSafety(tx: Transaction, answers: readonly OutpointEnrichment[]): BumpSafety {
  const byOutpoint = new Map(answers.map(answer => [answer.outpoint, answer]));
  const gaps = new Set<BumpSafetyGap>();
  const assets: BumpSafetyAsset[] = [];
  let checked: Set<string> | null = null;
  for (const outpoint of spentOutpoints(tx)) {
    const answer = byOutpoint.get(outpoint);
    const complete = new Set((answer?.freshness?.protocols ?? []).filter(entry => entry.state === 'answered').map(entry => entry.protocolId));
    checked = checked === null ? complete : new Set([...checked].filter(id => complete.has(id)));
    if (!answer) { gaps.add('input-unanswered'); continue; }
    if (answer.freshness?.met !== true) { gaps.add('index-open'); }
    for (const position of answer.positions ?? []) {
      // `spent` counts: this very transaction may be what spends it.
      if (position.state === 'burned' || position.state === 'invalidated') { continue; }
      assets.push({
        outpoint,
        protocolId: position.asset.protocolId,
        assetId: position.asset.assetId,
        name: position.asset.displayName || position.asset.ticker || position.asset.assetId,
        quantityAtomic: position.quantityAtomic ?? null,
        decimals: position.asset.decimals ?? null,
      });
    }
  }
  if (tx.vout.some(vout => DATA_OUTPUT.test(vout.scriptpubkey))) { gaps.add('data-output'); }
  if (tx.vin.some(vin => REVEAL.test(revealedScript(vin) ?? ''))) { gaps.add('script-reveal'); }
  return {
    tier: assets.length ? 'holds-asset' : gaps.size || !checked?.size ? 'not-fully-checked' : 'plain',
    assets,
    boundToSats: assets.some(asset => !FOLLOWS_OUTPUTS.has(asset.protocolId)),
    gaps: [...gaps],
    checkedProtocolIds: [...(checked ?? [])].sort(),
  };
}

/** Asks the indexes about the coins and judges what comes back. Never fails: a lost answer is an open one. */
export function readBumpSafety$(
  api: { getOutpoints$(outpoints: string[], freshness?: OutpointFreshnessRequest): Observable<OutpointBatchResponse> },
  tx: Transaction,
): Observable<BumpSafety> {
  const outpoints = spentOutpoints(tx).slice(0, BUMP_SAFETY_INPUT_LIMIT);
  const batches = Array.from({ length: Math.ceil(outpoints.length / BATCH) }, (_, i) => outpoints.slice(i * BATCH, (i + 1) * BATCH));
  return from(batches).pipe(
    mergeMap(batch => api.getOutpoints$(batch, REQUEST).pipe(map(response => response?.results ?? []), catchError(() => of([]))), 2),
    reduce((all, results) => all.concat(results), [] as OutpointEnrichment[]),
    map(answers => judgeBumpSafety(tx, answers)),
  );
}
