/**
 * ABSP tokens on BNB Smart Chain, DBTC among them, as Explorer shows them.
 *
 * The reader says how good each answer is. `live` comes from a running index.
 * `reference` repeats a reviewed launch record: supply today, burned amount,
 * holders and price are then null, which means not known and never zero.
 */
export const ABSP_CHAIN = 'eip155:56';
export const DBTC_ADDRESS = '0x7304a271349e3bc007c1d8841b5e6584d866dccb';
export const DBTC_LAUNCH = '0xeba0cfcf5914756b5162f765ecd6a374058873f3d34145f1daf6b1628ca6b8d1';
const CORE = 'https://bitcoinuniverse.io';
export const MARKET_HOME = `${CORE}/index/absp`;
export const INSCRIBE_HOME = 'https://inscribe.bitcoinuniverse.io/absp';

export interface AbspEvidence {
  readonly state: 'live' | 'reference'; readonly verifiedAt: string; readonly checkpoint: { readonly heightAtomic: string } | null;
  /** Set when Core did not answer and this is the last record it gave. */
  readonly retained?: { readonly readAt: string };
}
export interface AbspToken {
  readonly id: string;
  readonly address: string | null;
  readonly name: string;
  readonly symbol: string | null;
  readonly decimals: number | null;
  readonly category: string;
  readonly lifecycle: 'deployed' | 'upcoming' | 'archived';
  readonly creation: { readonly transactionHash: string; readonly blockHeightAtomic: string } | null;
  readonly supply: { readonly genesisAtomic: string | null; readonly currentAtomic: string | null; readonly burnedAtomic: string | null; readonly callableMint: boolean };
  readonly holders: number | null;
  readonly market: { readonly priceQuote: string; readonly quoteSymbol: string } | null;
  readonly links: { readonly core: string | null };
}
export interface AbspHolder { readonly address: string; readonly balanceAtomic: string }
export interface AbspEvent {
  readonly kind: string; readonly transactionHash: string; readonly blockHeightAtomic: string; readonly logIndex: number;
  readonly from: string | null; readonly to: string | null; readonly amountAtomic: string | null;
}
export interface AbspReceipt {
  readonly evidence: AbspEvidence; readonly transactionHash: string; readonly blockHeightAtomic: string;
  readonly status: 'indexed' | 'deployment-record'; readonly token: string; readonly events: readonly AbspEvent[]; readonly nextCursor: string | null;
  /** "finalized" once the chain can no longer replace its block. Anything else says nothing. */
  readonly finality?: string;
}

/** When the launch facts below were last reviewed by Core. */
export const LAUNCH_RECORD: AbspEvidence = { state: 'reference', verifiedAt: '2026-12-17T14:32:00.000Z', checkpoint: null };

/** DBTC as it was created. These facts cannot change, so the page never waits for them. */
export const DBTC: AbspToken = {
  id: `${ABSP_CHAIN}:${DBTC_ADDRESS}`, address: '0x7304a271349E3bC007C1D8841B5E6584d866DcCB', name: 'Hyper-Deflationary Bitcoin', symbol: 'DBTC', decimals: 18,
  category: 'official', lifecycle: 'deployed', creation: { transactionHash: DBTC_LAUNCH, blockHeightAtomic: '136045285' },
  supply: { genesisAtomic: '21000000000000000000000', currentAtomic: null, burnedAtomic: null, callableMint: false },
  holders: null, market: null, links: { core: `${CORE}/absp/dbtc` },
};
export const DBTC_LAUNCH_RECEIPT: AbspReceipt = {
  evidence: LAUNCH_RECORD, transactionHash: DBTC_LAUNCH, blockHeightAtomic: '136045285', status: 'deployment-record', token: DBTC.id, events: [], nextCursor: null,
};

export const isDbtc = (address: string | null | undefined): boolean => (address ?? '').toLowerCase().replace(`${ABSP_CHAIN}:`, '') === DBTC_ADDRESS;

/** Where to trade a token. Only a page on our own market is ever linked. */
export function marketOf(token: AbspToken | null): string {
  if (token && isDbtc(token.address)) { return `${CORE}/trade/absp`; }
  const link = token?.links?.core ?? '';
  return link.startsWith(`${CORE}/`) ? link : MARKET_HOME;
}

export interface Reference { readonly kind: 'token' | 'transaction' | 'name' | 'empty' | 'mistyped'; readonly value?: string }

/** What someone pasted: a contract, a transaction, or a name. A chain prefix is allowed. */
export function referenceOf(input: string): Reference {
  const value = (input || '').trim().replace(/^eip155:56:/i, '');
  if (!value) { return { kind: 'empty' }; }
  if (/^0x[0-9a-f]{64}$/i.test(value)) { return { kind: 'transaction', value: value.toLowerCase() }; }
  // Letter case is a checksum, so DBTC is always asked for in its own spelling.
  if (/^0x[0-9a-f]{40}$/i.test(value)) { return { kind: 'token', value: isDbtc(value) ? DBTC.address : value }; }
  if (/^0x/i.test(value) || !/^[\x20-\x7e]{1,64}$/.test(value)) { return { kind: 'mistyped' }; }
  const name = value.replace(/^\$/, '');
  return name.toLowerCase() === 'dbtc' ? { kind: 'token', value: DBTC.address } : { kind: 'name', value: name };
}

const ATOMIC = /^(?:0|[1-9][0-9]{0,77})$/;

/** An exact amount, cut (never rounded up) to a readable length. */
export function amount(atomic: string | null | undefined, decimals: number | null | undefined, places = 4): string | null {
  if (typeof atomic !== 'string' || !ATOMIC.test(atomic) || !Number.isInteger(decimals) || decimals < 0) { return null; }
  const digits = atomic.padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, ',');
  const rest = decimals ? digits.slice(-decimals).replace(/0+$/, '') : '';
  const shown = rest.slice(0, places).replace(/0+$/, '');
  if (!shown && rest && whole === '0') { return `under 0.${'0'.repeat(places - 1)}1`; }
  return shown ? `${whole}.${shown}` : whole;
}

/** A part of a whole from 0 to 1, or null when either is not known. */
export function shareOf(part: string | null, whole: string | null): number | null {
  if (!part || !whole || !ATOMIC.test(part) || !ATOMIC.test(whole) || whole === '0') { return null; }
  const share = Number(BigInt(part) * 1_000_000n / BigInt(whole)) / 1_000_000;
  return share <= 1 ? share : null;
}
export function percent(share: number | null): string | null {
  if (share === null) { return null; }
  return share > 0 && share < 0.001 ? $localize`:@@mempool.absp.under:under ${'0.1%'}:share:` : `${(share * 100).toFixed(1).replace(/\.0$/, '')}%`;
}

export const short = (value: string): string => value.length > 13 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
export const height = (value: string): string => value.replace(/\B(?=(\d{3})+$)/g, ',');

const WORDS: Readonly<Record<string, string>> = {
  genesis_mint: $localize`:@@mempool.absp.k-created:Created`, token_transfer: $localize`:@@mempool.absp.k-sent:Sent`, treasury_fee: $localize`:@@mempool.absp.k-fee:Project fee`, burn_to_dead: $localize`:@@mempool.absp.k-burned:Burned`, approval: $localize`:@@mempool.absp.k-approval:Spending allowed`,
  pair_mint: $localize`:@@mempool.absp.k-pool-in:Added to pool`, pair_burn: $localize`:@@mempool.absp.k-pool-out:Taken from pool`, pair_swap: $localize`:@@mempool.absp.k-traded:Traded`, pair_sync: $localize`:@@mempool.absp.k-sync:Pool updated`,
};
/** Words the templates choose between. */
export const SAY = {
  onBsc: $localize`:@@mempool.absp.on-bsc:On BNB Smart Chain`,
  notKnown: $localize`:@@mempool.absp.not-known:Not known`,
  open: $localize`:@@mempool.absp.open:More can be made`,
  closed: $localize`:@@mempool.absp.closed:Closed. No more can be made.`,
  copy: $localize`:@@mempool.absp.copy:Copy`,
  copied: $localize`:@@mempool.absp.copied:Copied`,
  addressCopied: $localize`:@@mempool.absp.address-copied:Address copied`,
  nobody: $localize`:@@mempool.absp.nobody:Nobody holds it.`,
  noHolders: $localize`:@@mempool.absp.no-holders:We don’t have its holders yet.`,
  onlyPool: $localize`:@@mempool.absp.only-pool:Only automatic pool updates.`,
  noActivity: $localize`:@@mempool.absp.no-activity:We have no record of its activity yet.`,
  othersOff: $localize`:@@mempool.absp.others-off:Other tokens can’t be listed right now.`,
  off: $localize`:@@mempool.absp.off:Not available right now.`,
  noneKnown: $localize`:@@mempool.absp.none-known:None that we know of.`,
  none: $localize`:@@mempool.absp.none:None.`,
  all: $localize`:@@mempool.absp.all:All ABSP tokens`,
  gone: $localize`:@@mempool.absp.gone:Nobody. Gone for good.`,
  firstPool: $localize`:@@mempool.absp.first-pool:The first part has only automatic pool updates.`,
  onlyPoolHere: $localize`:@@mempool.absp.only-pool-here:Only automatic pool updates in this transaction.`,
  loading: $localize`:@@mempool.absp.loading:Loading…`,
  rest: $localize`:@@mempool.absp.rest:Show the rest`,
  record: $localize`:@@mempool.absp.from-record:From the launch record.`,
  final: $localize`:@@mempool.absp.final:Final. It can’t be undone.`,
  recorded: $localize`:@@mempool.absp.recorded:Recorded in a block. We can’t say yet if it is final.`,
  noRecord: $localize`:@@mempool.absp.no-record:We have no DBTC record of this transaction.`,
  maybeNew: $localize`:@@mempool.absp.maybe-new:If it is new, this can take a minute. We keep checking.`,
  maybeOther: $localize`:@@mempool.absp.maybe-other:It may be about another token.`,
  cantTell: $localize`:@@mempool.absp.cant-tell:We can’t look this one up right now. That does not mean it failed.`,
  keepChecking: $localize`:@@mempool.absp.keep-checking:We keep checking.`,
  back: (name: string): string => $localize`:@@mempool.absp.back:Back to ${name}:name:`,
  noRecordTo: (block: string): string => $localize`:@@mempool.absp.no-record-to:We have no DBTC record of this transaction up to block ${block}:block:.`,
};

/** Steps that always move an amount from one address to another, so a gap in one is said out loud. */
export const movesToken = (kind: string): boolean => ['token_transfer', 'treasury_fee', 'burn_to_dead'].includes(kind);
export const wordFor = (kind: string): string => WORDS[kind] ?? $localize`:@@mempool.absp.k-other:Other`;
/** Pool bookkeeping, true but of no use to someone reading a receipt. */
export const isBookkeeping = (event: AbspEvent): boolean => event.kind === 'pair_sync';

/** One word for a whole receipt. Half a receipt is never given a name. */
export function receiptTitle(receipt: AbspReceipt): string {
  if (receipt.status === 'deployment-record') { return $localize`:@@mempool.absp.t-launch:Launch`; }
  if (receipt.nextCursor !== null) { return $localize`:@@mempool.absp.receipt:Receipt`; }
  const has = (kind: string): boolean => receipt.events.some((event) => event.kind === kind);
  if (has('genesis_mint')) { return $localize`:@@mempool.absp.t-launch:Launch`; }
  if (has('pair_swap')) { return $localize`:@@mempool.absp.t-trade:Trade`; }
  if (has('pair_mint') || has('pair_burn')) { return $localize`:@@mempool.absp.t-pool:Pool change`; }
  if (has('token_transfer')) { return $localize`:@@mempool.absp.t-transfer:Transfer`; }
  return has('burn_to_dead') ? $localize`:@@mempool.absp.t-burn:Burn` : has('approval') ? $localize`:@@mempool.absp.t-approval:Approval` : $localize`:@@mempool.absp.receipt:Receipt`;
}

export type Trouble = 'mistyped' | 'missing' | 'no-events' | 'waiting' | 'moved' | 'unknown';

/** Why a read failed. A bare 404 means the reader is not there, not that the token is not. */
export function troubleOf(error: any): Trouble {
  switch (error?.error?.error) {
    case 'invalid-request': return 'mistyped';
    case 'not-registered': return 'missing';
    case 'no-indexed-events': return 'no-events';
    case 'index-not-live': case 'unconfigured': return 'waiting';
    case 'cursor-stale': return 'moved';
    default: return 'unknown';
  }
}

/** The last block that was searched, when the answer says it. */
export function searchedTo(error: any): string | null {
  const block = error?.error?.searchedThroughAtomic;
  return typeof block === 'string' && ATOMIC.test(block) ? block : null;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** A kept record has to say when it was read, and is never live. */
const isEvidence = (value: any): boolean => (value?.state === 'live' && !!value.checkpoint && !value.retained) ||
  (value?.state === 'reference' && (!value.retained || !Number.isNaN(Date.parse(value.retained.readAt))));

/** Refuses an answer for another chain or contract, and one that lets DBTC be minted. */
export function checkedToken(token: any, wanted?: string): AbspToken {
  const address = token?.address ?? null;
  if (token?.chain !== ABSP_CHAIN || typeof token.name !== 'string' || !token.supply || !(address === null || ADDRESS.test(address)) ||
      (address !== null && token.id !== `${ABSP_CHAIN}:${address.toLowerCase()}`) || (address === null && token.lifecycle !== 'upcoming') ||
      (wanted && address?.toLowerCase() !== wanted.toLowerCase()) || (isDbtc(address) && token.supply.callableMint !== false)) { throw new Error('Not the token that was asked for.'); }
  const supply = { genesisAtomic: token.supply.genesisAtomic ?? null, currentAtomic: token.supply.currentAtomic ?? null, burnedAtomic: token.supply.burnedAtomic ?? null, callableMint: token.supply.callableMint };
  // A field that is not there is unknown, and nobody holding a token that has supply is a gap, not a fact.
  const counted = Number.isSafeInteger(token.holders) && token.holders >= 0 && !(token.holders === 0 && supply.currentAtomic !== '0');
  return { ...token, supply, holders: counted ? token.holders : null, market: token.market?.priceQuote && token.market?.quoteSymbol ? token.market : null, creation: token.creation ?? null };
}

/** Holders, activity and receipts exist only in a running index. A recorded sample is never one. */
export function liveEvidence(value: any): AbspEvidence {
  if (checkedEvidence(value).state !== 'live') { throw new Error('Recorded data is not live data.'); }
  return value;
}

export function checkedEvidence(value: any): AbspEvidence {
  if (!isEvidence(value)) { throw new Error('The answer does not say how good it is.'); }
  return value;
}
