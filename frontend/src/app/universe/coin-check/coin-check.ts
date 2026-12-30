import { Observable, catchError, concat, concatMap, defer, from, map, of, startWith, switchMap, takeWhile, timer } from 'rxjs';
import { Utxo } from '@interfaces/electrs.interface';
import { ExplorerOutpointPosition, OutpointBatchResponse, OutpointEnrichment, OutpointFreshnessRequest } from '@app/universe/universe.types';

/**
 * Which coins of an address carry art or tokens, before they are spent.
 *
 * What a coin carries is fixed when the coin is made. Two things follow. An
 * answer stays true for as long as the coin is unspent, so it is kept and never
 * asked for again. And an index that trails the chain still knows everything
 * about a coin from a block it has read, so its height is compared with the
 * block of the coin and not with the tip.
 *
 * A gap never reads as empty. A late, silent or partial index leaves the coin
 * open, and so does a coin that is not in a block yet.
 */

const BATCH = 50;
/** Coins past this many stay open instead of loading the indexes. */
export const COIN_CHECK_LIMIT = 200;
/** The most the server takes. The height of each coin is what decides here. */
const REQUEST: OutpointFreshnessRequest = { maxLagBlocks: 144 };
/** Pauses before each new round for the coins that are still open. */
export const COIN_CHECK_WAITS_MS: readonly number[] = [4_000, 6_000, 10_000, 15_000, 20_000];
/** Without a full answer from these, a coin is never called empty. */
const ESSENTIAL: readonly string[] = ['ordinals', 'runes'];

export type CoinVerdict = 'keep' | 'nothing-found' | 'open';

export interface CoinAsset {
  readonly protocolId: string;
  readonly assetId: string;
  readonly name: string;
  readonly quantityAtomic: string | null;
  readonly decimals: number | null;
}

export interface CheckedCoin {
  readonly outpoint: string;
  readonly txid: string;
  readonly vout: number;
  readonly value: number;
  /** The block it is in, or null while it waits for one. */
  readonly height: number | null;
  readonly verdict: CoinVerdict;
  readonly assets: readonly CoinAsset[];
}

export interface CoinCheck {
  readonly coins: readonly CheckedCoin[];
  /** Protocols that every coin called empty has a full answer for. */
  readonly protocolIds: readonly string[];
  /** False once every coin is settled or the last round is over. */
  readonly running: boolean;
}

interface Known {
  readonly answered: ReadonlySet<string>;
  readonly assets: ReadonlyMap<string, CoinAsset>;
}

export interface CoinKnowledge {
  readonly byOutpoint: ReadonlyMap<string, Known>;
  /** Every protocol an answer has named so far. All of them must be in for an empty verdict. */
  readonly protocolIds: ReadonlySet<string>;
}

export const NOTHING_KNOWN: CoinKnowledge = { byOutpoint: new Map(), protocolIds: new Set() };

type OutpointReader = { getOutpoints$(outpoints: string[], freshness?: OutpointFreshnessRequest): Observable<OutpointBatchResponse> };

export function outpointOf(coin: Pick<Utxo, 'txid' | 'vout'>): string {
  return `${coin.txid}:${coin.vout}`;
}

function heightOf(coin: Utxo): number | null {
  const height = coin.status?.confirmed ? coin.status.block_height : null;
  return Number.isSafeInteger(height) && height > 0 ? height : null;
}

function assetOf(position: ExplorerOutpointPosition): CoinAsset {
  return {
    protocolId: position.asset.protocolId,
    assetId: position.asset.assetId,
    name: position.asset.displayName || position.asset.ticker || position.asset.assetId,
    quantityAtomic: position.quantityAtomic ?? null,
    decimals: position.asset.decimals ?? null,
  };
}

/** True when an index had read the block of the coin and told everything it knows about it. */
function complete(entry: { state: string; indexedHeightAtomic: string | null }, height: number | null): boolean {
  return entry.state === 'answered' && height !== null
    && /^\d{1,12}$/.test(entry.indexedHeightAtomic ?? '') && Number(entry.indexedHeightAtomic) >= height;
}

/** Adds one set of answers to what is known. Answers about other coins are dropped. */
export function learn(known: CoinKnowledge, coins: readonly Utxo[], answers: readonly OutpointEnrichment[]): CoinKnowledge {
  const heights = new Map(coins.map(coin => [outpointOf(coin), heightOf(coin)]));
  const byOutpoint = new Map(known.byOutpoint);
  const protocolIds = new Set(known.protocolIds);
  for (const answer of answers) {
    if (!answer || !heights.has(answer.outpoint)) { continue; }
    const before = byOutpoint.get(answer.outpoint);
    const answered = new Set(before?.answered);
    const assets = new Map(before?.assets);
    for (const entry of answer.freshness?.protocols ?? []) {
      protocolIds.add(entry.protocolId);
      if (complete(entry, heights.get(answer.outpoint))) { answered.add(entry.protocolId); }
    }
    for (const position of answer.positions ?? []) {
      if (position.outpoint !== answer.outpoint || position.state === 'burned' || position.state === 'invalidated') { continue; }
      const asset = assetOf(position);
      assets.set(`${asset.protocolId} ${asset.assetId}`, asset);
    }
    byOutpoint.set(answer.outpoint, { answered, assets });
  }
  return { byOutpoint, protocolIds };
}

export function judgeCoin(coin: Utxo, known: CoinKnowledge): CheckedCoin {
  const outpoint = outpointOf(coin);
  const entry = known.byOutpoint.get(outpoint);
  const assets = [...(entry?.assets.values() ?? [])];
  const needed = new Set([...ESSENTIAL, ...known.protocolIds]);
  const empty = !!entry && [...needed].every(id => entry.answered.has(id));
  return {
    outpoint,
    txid: coin.txid,
    vout: coin.vout,
    value: coin.value,
    height: heightOf(coin),
    verdict: assets.length ? 'keep' : empty ? 'nothing-found' : 'open',
    assets,
  };
}

/** Coins another round can still settle. One that waits for a block cannot be. */
function askable(coins: readonly Utxo[], known: CoinKnowledge): Utxo[] {
  return coins.slice(0, COIN_CHECK_LIMIT).filter(coin => {
    const { verdict, height } = judgeCoin(coin, known);
    return verdict === 'open' && height !== null;
  });
}

function report(coins: readonly Utxo[], known: CoinKnowledge, running: boolean): CoinCheck {
  return { coins: coins.map(coin => judgeCoin(coin, known)), protocolIds: [...new Set([...ESSENTIAL, ...known.protocolIds])], running };
}

/**
 * Asks about every coin, then again about the ones left open, a little later
 * each time. Emits after each answer. A failed request only leaves its coins open.
 */
export function checkCoins$(
  api: OutpointReader,
  coins: readonly Utxo[],
  start: CoinKnowledge = NOTHING_KNOWN,
  waits: readonly number[] = COIN_CHECK_WAITS_MS,
): Observable<{ readonly known: CoinKnowledge; readonly check: CoinCheck }> {
  let known = start;
  const round$ = defer(() => {
    const open = askable(coins, known);
    const batches = Array.from({ length: Math.ceil(open.length / BATCH) }, (_, i) => open.slice(i * BATCH, (i + 1) * BATCH));
    return from(batches).pipe(
      concatMap(batch => api.getOutpoints$(batch.map(outpointOf), REQUEST).pipe(
        map(response => response?.results ?? []),
        catchError(() => of([] as OutpointEnrichment[])),
      )),
      map(answers => { known = learn(known, coins, answers); }),
    );
  });
  const later$ = from(waits).pipe(concatMap(wait => defer(() => askable(coins, known).length ? timer(wait).pipe(switchMap(() => round$)) : of(undefined))));
  return concat(
    concat(round$, later$).pipe(
      startWith(undefined),
      map(() => ({ known, check: report(coins, known, true) })),
      takeWhile(() => askable(coins, known).length > 0, false),
    ),
    defer(() => of({ known, check: report(coins, known, false) })),
  );
}

/** The coins of one verdict, the most valuable first. */
export function coinsWith(check: CoinCheck, verdict: CoinVerdict): CheckedCoin[] {
  return check.coins.filter(coin => coin.verdict === verdict).sort((a, b) => b.value - a.value);
}

/** One coin to a line, the way wallets with coin control name them. */
export function coinList(coins: readonly CheckedCoin[]): string {
  return coins.map(coin => coin.outpoint).join('\n');
}
