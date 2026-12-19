/**
 * Identifier recognition for Universe search.
 *
 * Pure functions, no I/O. The search box has to decide what a user typed
 * before it can route anywhere, and that decision must be deterministic:
 * the same string always produces the same candidate list in the same order.
 * Nothing here calls a network, so a query never leaves the browser to be
 * classified.
 *
 * Base Bitcoin identifiers (address, txid, block hash, block height) stay with
 * the upstream search matcher. This module only adds the identifier classes
 * upstream has no concept of.
 */

export type UniverseIdentifierKind =
  | 'outpoint'
  | 'inscription-id'
  | 'inscription-number'
  | 'rune-name'
  | 'rune-id'
  | 'sat'
  | 'protocol'
  | 'intent';

export interface UniverseIdentifier {
  readonly kind: UniverseIdentifierKind;
  /** Normalized value used for routing and display. */
  readonly value: string;
  /** Router path segments for this identifier. */
  readonly route: readonly string[];
  /**
   * Rank among candidates for one query. Lower sorts first. Exactness beats
   * plausibility, so a full inscription id outranks a protocol name prefix.
   */
  readonly rank: number;
}

const TXID = /^[0-9a-f]{64}$/;
const UNSIGNED = /^(0|[1-9][0-9]{0,9})$/;
/** Rune names are A to Z with optional spacers, at most 28 letters. */
const RUNE_LETTERS = /^[A-Z]{1,28}$/;
const RUNE_SPACERS = /[•.]/g;

/** Highest sat number that can ever exist, so a plain integer above a block height is still bounded. */
const MAXIMUM_SAT = 2_099_999_997_690_000n;

/** A protocol entry as far as identifier matching is concerned. */
export interface ProtocolNameSource {
  readonly id: string;
  readonly aliases?: readonly string[];
  readonly displayName?: string;
  readonly shortName?: string;
}

function outpointOf(text: string): UniverseIdentifier | null {
  const parts = text.split(':');
  if (parts.length !== 2) {return null;}
  const [txid, vout] = parts;
  if (!TXID.test(txid) || !UNSIGNED.test(vout)) {return null;}
  const value = `${txid}:${vout}`;
  return { kind: 'outpoint', value, route: ['/outpoint', txid, vout], rank: 0 };
}

function inscriptionIdOf(text: string): UniverseIdentifier | null {
  const separator = text.indexOf('i');
  if (separator !== 64) {return null;}
  const txid = text.slice(0, 64);
  const index = text.slice(65);
  if (!TXID.test(txid) || !UNSIGNED.test(index)) {return null;}
  const value = `${txid}i${index}`;
  return {
    kind: 'inscription-id',
    value,
    route: ['/inscription', value],
    rank: 0,
  };
}

/**
 * Inscription numbers need an explicit marker. A bare integer is a block
 * height to every Bitcoin user, and silently stealing that meaning would make
 * the most common search in the product unreliable. Cursed inscriptions carry
 * their own marker already, because they are negative.
 */
function inscriptionNumberOf(text: string): UniverseIdentifier | null {
  const negative = text.startsWith('-');
  const body = negative ? text.slice(1) : text.replace(/^#/, '');
  if (body === text && !negative) {return null;}
  if (!UNSIGNED.test(body)) {return null;}
  const value = negative ? `-${body}` : body;
  return {
    kind: 'inscription-number',
    value,
    route: ['/inscription', value],
    rank: 1,
  };
}

/** Bitcoin Runes activated at block 840,000; lower block:tx pairs (e.g. 2:0) belong to Alkanes. */
const RUNES_ACTIVATION_BLOCK = 840_000n;
const BRC20_KNOWN_TICKERS = new Set([
  'ORDI', 'SATS', 'RATS', 'WZRD', 'PIZA', 'MUBI', 'TRAC', 'BTCS', 'MEME', 'PEPE', 'PUPS', 'NODE',
]);

function runeIdOf(text: string): UniverseIdentifier | null {
  const parts = text.split(':');
  if (parts.length !== 2) {return null;}
  const [block, index] = parts;
  if (!UNSIGNED.test(block) || !UNSIGNED.test(index)) {return null;}
  const value = `${block}:${index}`;
  // Genesis Rune UNCOMMON•GOODS has Rune ID 1:0; other pre-840,000 block:tx pairs (e.g. 2:0) belong to Alkanes.
  if (value === '1:0') {
    return { kind: 'rune-id', value, route: ['/rune', value], rank: 0 };
  }
  if (BigInt(block) < RUNES_ACTIVATION_BLOCK) {
    return { kind: 'protocol', value: 'alkanes', route: ['/protocols', 'alkanes'], rank: 1 };
  }
  return { kind: 'rune-id', value, route: ['/rune', value], rank: 0 };
}

function brc20TickerOf(text: string): UniverseIdentifier | null {
  if (!BRC20_KNOWN_TICKERS.has(text)) {return null;}
  return { kind: 'protocol', value: 'brc20', route: ['/protocols', 'brc20'], rank: 1 };
}

function runeNameOf(text: string): UniverseIdentifier | null {
  const letters = text.replace(RUNE_SPACERS, '');
  if (!RUNE_LETTERS.test(letters)) {return null;}
  // Short names (< 5 letters) cannot be Bitcoin mainnet Runes yet and collide
  // with 4-letter BRC-20 tickers (e.g. ORDI, SATS) and English words.
  if (letters.length < 5) {return null;}
  return {
    kind: 'rune-name',
    value: letters,
    route: ['/rune', letters],
    rank: 2,
  };
}

function satOf(text: string): UniverseIdentifier | null {
  const match = /^sat:(0|[1-9][0-9]{0,15})$/.exec(text);
  if (!match) {return null;}
  if (BigInt(match[1]) > MAXIMUM_SAT) {return null;}
  return { kind: 'sat', value: match[1], route: ['/sat', match[1]], rank: 0 };
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, '');
}

/**
 * Protocol matches are prefix matches on the id, aliases, and display names,
 * so typing "run" offers Runes before the user finishes the word.
 */
export function matchProtocols(
  query: string,
  protocols: readonly ProtocolNameSource[],
  limit = 5,
): UniverseIdentifier[] {
  const needle = normalizeName(query);
  if (needle.length < 2) {return [];}
  const matches: { identifier: UniverseIdentifier; exact: boolean }[] = [];
  for (const protocol of protocols) {
    const names = [
      protocol.id,
      protocol.shortName ?? '',
      protocol.displayName ?? '',
      ...(protocol.aliases ?? []),
    ].filter(Boolean);
    let exact = false;
    let hit = false;
    for (const name of names) {
      const normalized = normalizeName(name);
      if (normalized === needle) {
        exact = true;
        hit = true;
        break;
      }
      if (normalized.startsWith(needle)) {hit = true;}
    }
    if (!hit) {continue;}
    matches.push({
      exact,
      identifier: {
        kind: 'protocol',
        value: protocol.id,
        route: ['/protocols', protocol.id],
        rank: exact ? 1 : 3,
      },
    });
  }
  return matches
    .sort((a, b) => {
      if (a.exact !== b.exact) {return a.exact ? -1 : 1;}
      return a.identifier.value.localeCompare(b.identifier.value);
    })
    .slice(0, limit)
    .map((match) => match.identifier);
}

/**
 * All Universe identifiers a query could name, best candidate first.
 * An empty array means the query is not a Universe identifier; the caller then
 * falls back to the base Bitcoin matcher.
 */
export function classifyUniverseQuery(
  rawQuery: string,
  protocols: readonly ProtocolNameSource[] = [],
): UniverseIdentifier[] {
  const query = (rawQuery ?? '').trim();
  if (!query || query.length > 200) {return [];}
  const lower = query.toLowerCase();
  const upper = query.toUpperCase();

  const candidates: UniverseIdentifier[] = [];
  const push = (identifier: UniverseIdentifier | null): void => {
    if (identifier) {candidates.push(identifier);}
  };

  push(outpointOf(lower));
  push(inscriptionIdOf(lower));
  push(inscriptionNumberOf(query));
  push(runeIdOf(query));
  push(satOf(lower));
  const protocolMatches = matchProtocols(query, protocols);
  const ticker = brc20TickerOf(upper);
  // A ticker that is also the start of a protocol name (ORDI, Ordinals) is most
  // likely that name being typed, so the name leads and the token follows.
  push(ticker && protocolMatches.some((match) => match.value !== ticker.value) ? { ...ticker, rank: 4 } : ticker);
  // Rune names are case insensitive to type but always display uppercase.
  push(runeNameOf(upper));
  candidates.push(...protocolMatches);

  return candidates.sort((a, b) => a.rank - b.rank);
}

/** Short human label for a candidate, used in the result list. */
export function identifierKindLabel(kind: UniverseIdentifierKind): string {
  switch (kind) {
    case 'outpoint':
      return $localize`:@@universe.search.kind-outpoint:Outpoint`;
    case 'inscription-id':
      return $localize`:@@universe.search.kind-inscription:Inscription`;
    case 'inscription-number':
      return $localize`:@@universe.search.kind-inscription-number:Inscription number`;
    case 'rune-name':
      return $localize`:@@universe.search.kind-rune:Rune`;
    case 'rune-id':
      return $localize`:@@universe.search.kind-rune-id:Rune ID`;
    case 'sat':
      return $localize`:@@universe.search.kind-sat:Sat`;
    case 'protocol':
      return $localize`:@@universe.search.kind-protocol:Protocol`;
    case 'intent':
      return $localize`:@@universe.search.kind-intent:Explorer`;
    default:
      return '';
  }
}

export interface ChainAddressHint {
  readonly kind: 'dogecoin-address' | 'zcash-transparent' | 'zcash-shielded';
  readonly value: string;
  readonly route?: readonly string[];
  readonly notice?: string;
}

const DOGECOIN_ADDRESS = /^[DA9][1-9A-HJ-NP-Za-km-z]{33}$/;
const ZCASH_TRANSPARENT = /^t[13][1-9A-HJ-NP-Za-km-z]{33}$/;
const ZCASH_SHIELDED = /^(?:zs1[0-9a-z]{60,}|u1[0-9a-z]{60,}|zc[1-9A-HJ-NP-Za-km-z]{80,})$/i;

/**
 * Deterministic client-side recognition for Dogecoin transparent addresses,
 * Zcash transparent addresses, and Zcash shielded prefixes (transparent-only notice).
 */
export function detectChainAddressHint(rawQuery: string): ChainAddressHint | null {
  const query = (rawQuery ?? '').trim();
  if (!query || query.length > 256) {
    return null;
  }
  if (ZCASH_SHIELDED.test(query)) {
    return {
      kind: 'zcash-shielded',
      value: query,
      notice: 'Zcash shielded addresses (zs1/u1/zc) are private and cannot be looked up on-chain. Universe Explorer supports transparent Zcash addresses (t1/t3) only.',
    };
  }
  if (ZCASH_TRANSPARENT.test(query)) {
    return {
      kind: 'zcash-transparent',
      value: query,
      route: ['/zcash/address', query],
    };
  }
  if (DOGECOIN_ADDRESS.test(query)) {
    return {
      kind: 'dogecoin-address',
      value: query,
      route: ['/dogecoin/address', query],
    };
  }
  return null;
}

interface IntentRule {
  readonly keywords: readonly string[];
  readonly label: string;
  readonly route: readonly string[];
}

const EXPLORER_INTENT_RULES: readonly IntentRule[] = [
  { keywords: ['fee', 'fees', 'current fees', 'fee rate', 'next block fee', 'sat/vb'], label: 'Bitcoin fees now', route: ['/'] },
  { keywords: ['latest block', 'recent blocks', 'blocks', 'block list'], label: 'Recent Bitcoin blocks', route: ['/blocks'] },
  { keywords: ['mempool graph', 'mempool charts', 'mempool status', 'mempool size'], label: 'Mempool size & fee charts', route: ['/graphs/mempool'] },
  { keywords: ['mining', 'hashrate', 'mining pools', 'difficulty'], label: 'Mining pools & hashrate', route: ['/mining'] },
  { keywords: ['status', 'system status', 'chain status', 'health', 'source health'], label: 'System status', route: ['/system-status'] },
  { keywords: ['agent', 'agents', 'mcp', 'llms', 'llms.txt', 'openapi', 'agent access'], label: 'Connect your AI', route: ['/agents'] },
  { keywords: ['data studio', 'mcp playground', 'sql', 'datasets'], label: 'Data Studio & MCP playground', route: ['/data'] },
  { keywords: ['api docs', 'rest api', 'websocket api'], label: 'API docs', route: ['/docs/api/rest'] },
  { keywords: ['portfolio', 'utxo tracker', 'holdings'], label: 'Your portfolio', route: ['/portfolio'] },
  { keywords: ['saved', 'bookmarks'], label: 'Saved pages & bookmarks', route: ['/saved'] },
  { keywords: ['pulse', 'live protocol', 'protocol activity'], label: 'Live activity (Pulse)', route: ['/pulse'] },
  { keywords: ['dogecoin', 'doge'], label: 'Dogecoin explorer', route: ['/dogecoin'] },
  { keywords: ['zcash', 'zec'], label: 'Zcash explorer', route: ['/zcash'] },
  { keywords: ['broadcast', 'push tx', 'send raw', 'push transaction'], label: 'Broadcast raw transaction', route: ['/tx/push'] },
  { keywords: ['calculator', 'sats to btc', 'btc to sats'], label: 'BTC and sats calculator', route: ['/tools/calculator'] },
  { keywords: ['workbench', 'psbt', 'script decoder', 'miniscript'], label: 'Script and PSBT tools', route: ['/tools/workbench'] },
  { keywords: ['pqsb', 'pqsb-segwit', 'espresso', 'quantum safe', 'quantum readiness', 'quantum'], label: 'Quantum readiness', route: ['/intelligence/quantum/pqsb'] },
  // Features by the name people use for them, so typing "lightning" or "swap"
  // goes straight to the page instead of to a menu.
  { keywords: ['lightning', 'lightning network', 'ln'], label: 'Lightning reliability', route: ['/lightning/reliability'] },
  { keywords: ['lightning address', 'lnurl', 'zap', 'zaps', 'nostr wallet connect', 'nwc'], label: 'Lightning payments', route: ['/payments'] },
  { keywords: ['swap', 'swaps', 'submarine swap', 'atomic swap', 'boltz'], label: 'Swaps', route: ['/swaps'] },
  { keywords: ['ark', 'arkade', 'vtxo'], label: 'Ark', route: ['/ark'] },
  { keywords: ['rgb'], label: 'RGB', route: ['/rgb'] },
  { keywords: ['taproot assets', 'taro'], label: 'Taproot Assets', route: ['/taproot-assets'] },
  { keywords: ['ecash', 'cashu', 'fedimint'], label: 'Ecash', route: ['/ecash'] },
  { keywords: ['payjoin'], label: 'Payjoin', route: ['/payments/payjoin'] },
  { keywords: ['silent payment', 'silent payments', 'sp1'], label: 'Silent payments', route: ['/payments/silent'] },
  { keywords: ['coinjoin', 'joinmarket', 'wasabi', 'whirlpool', 'wabisabi'], label: 'CoinJoin', route: ['/privacy/collaborative'] },
  { keywords: ['timestamp', 'opentimestamps', 'ots', 'proof of existence'], label: 'Timestamp a file', route: ['/tools/timestamp'] },
  { keywords: ['multisig', 'musig', 'musig2', 'shared wallet'], label: 'Shared wallets', route: ['/tools/multiparty'] },
  { keywords: ['liquid', 'l-btc'], label: 'Liquid', route: ['/liquid/observatory'] },
  { keywords: ['bridge', 'bridges', 'bitvm', 'layer 2', 'l2'], label: 'Bitcoin bridges', route: ['/l2'] },
  { keywords: ['staking', 'babylon'], label: 'Bitcoin staking', route: ['/protocols/bitcoin-staking'] },
  { keywords: ['proof of reserves', 'reserves', 'exchange reserves'], label: 'Proof of reserves', route: ['/intelligence/reserves'] },
  { keywords: ['rbf', 'replacement', 'replacements', 'replace by fee'], label: 'Fee bumps (RBF)', route: ['/rbf'] },
  { keywords: ['accelerate', 'stuck transaction', 'speed up', 'cpfp'], label: 'Speed up a payment', route: ['/mempool/submission'] },
  { keywords: ['fee estimator', 'estimate fee', 'how much fee'], label: 'Fee estimator', route: ['/tools/fee-estimator'] },
  { keywords: ['node', 'bitcoin core', 'full node'], label: 'This node', route: ['/node'] },
  { keywords: ['peers', 'network map', 'nodes map'], label: 'Bitcoin peers', route: ['/network/global'] },
  { keywords: ['stratum', 'stratum v2', 'decentralised mining', 'decentralized mining', 'p2pool', 'braidpool', 'ocean', 'datum'], label: 'Decentralised mining', route: ['/mining/decentralized'] },
  { keywords: ['dlc', 'discreet log', 'oracle'], label: 'Bitcoin contracts (DLC)', route: ['/contracts/dlc'] },
  { keywords: ['vault', 'vaults', 'covenant', 'covenants', 'op_ctv', 'ctv'], label: 'Bitcoin vaults', route: ['/labs/vaults'] },
  { keywords: ['fractal'], label: 'Fractal Bitcoin', route: ['/fractal'] },
];

/**
 * Deterministic natural-language query router ("Ask Explorer").
 * Runs 100% locally with zero in-app LLM inference.
 */
export function matchExplorerIntent(rawQuery: string): UniverseIdentifier[] {
  const query = (rawQuery ?? '').trim().toLowerCase().replace(/[?!.]+$/g, '').trim();
  if (query.length < 3 || query.length > 120) {
    return [];
  }

  const results: UniverseIdentifier[] = [];

  if (query === 'genesis' || query === 'genesis block' || query === 'block 0') {
    results.push({ kind: 'intent', value: 'Genesis block (#0)', route: ['/block', '0'], rank: 1 });
  }
  const blockMatch = /^block\s+#?(\d{1,8})$/.exec(query);
  if (blockMatch && blockMatch[1] !== '0') {
    results.push({ kind: 'intent', value: `Bitcoin Block #${blockMatch[1]}`, route: ['/block', blockMatch[1]], rank: 1 });
  }
  const inscriptionMatch = /^inscription\s+#?(-?\d{1,10})$/.exec(query);
  if (inscriptionMatch) {
    results.push({ kind: 'intent', value: `Inscription #${inscriptionMatch[1]}`, route: ['/inscription', inscriptionMatch[1]], rank: 1 });
  }
  const satMatch = /^sat(?:oshi)?\s+#?(\d{1,16})$/.exec(query);
  if (satMatch && BigInt(satMatch[1]) <= MAXIMUM_SAT) {
    results.push({ kind: 'intent', value: `Satoshi ${satMatch[1]}`, route: ['/sat', satMatch[1]], rank: 1 });
  }
  const runeMatch = /^rune\s+([a-z•.\s]{3,36})$/.exec(query);
  if (runeMatch) {
    const clean = runeMatch[1].replace(/[\s•.]+/g, '').toUpperCase();
    if (RUNE_LETTERS.test(clean) && clean.length >= 3) {
      results.push({ kind: 'intent', value: `Rune ${clean}`, route: ['/rune', clean], rank: 1 });
    }
  }

  for (const rule of EXPLORER_INTENT_RULES) {
    const matched = rule.keywords.some((kw) => query === kw || (query.length >= 4 && kw.includes(query)) || (kw.length >= 4 && query.includes(kw)));
    if (matched) {
      results.push({
        kind: 'intent',
        value: rule.label,
        route: rule.route,
        rank: 4,
      });
    }
  }

  return results.slice(0, 4);
}
