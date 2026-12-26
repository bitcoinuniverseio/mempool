/**
 * Reads a Lightning offer (BOLT 12) on the device. An offer is not secret and
 * not signed: everything a person wants to know before paying is in its text.
 */
export interface ReadOffer {
  /** The offer in one piece, ready for a wallet. */
  readonly text: string;
  readonly what: string | null;
  readonly who: string | null;
  /** Thousandths of a sat, or the smallest unit of `currency`. Null when the payer picks. */
  readonly amount: bigint | null;
  readonly currency: string | null;
  /** Null: one only. 0: as many as you like. */
  readonly most: bigint | null;
  readonly endsAt: number | null;
  readonly hidden: boolean;
  readonly chains: readonly string[];
  /** It asks for something this reader, and maybe a wallet, does not know. */
  readonly newer: boolean;
}

const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const KNOWN = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
/** Block one of each network, in the byte order offers use. */
export const CHAINS: Record<string, string> = {
  mainnet: '6fe28c0ab6f1b372c1a6a246ae63f74f931e8365e15a089c68d6190000000000',
  signet: 'f61eee3b63a380a477a063af32b2bbc97c9ff9f01f2c4225e973988108000000',
  testnet: '43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000',
  testnet4: '43f08bdab050e35b567c864b91f47f50ae725ae2de53bcfbbaf284da00000000',
  regtest: '06226e46111a0b59caaf126043eb5bbf28c34f3a5e332a1fc7b2b73cf188910f',
};
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** The offer inside whatever was pasted: a payment link, a QR text, or the bare offer. */
export function findOffer(pasted: string): string {
  const text = pasted.trim();
  const inLink = /[?&]lno=([^&\s]+)/i.exec(text);
  return (inLink ? inLink[1] : text.replace(/^lightning:(\/\/)?/i, '')).replace(/\+\s*/g, '').trim();
}

function toBytes(offer: string): Uint8Array {
  if (offer !== offer.toLowerCase() && offer !== offer.toUpperCase()) { throw new Error('mixed letters'); }
  const lower = offer.toLowerCase();
  if (!lower.startsWith('lno1') || lower.length < 6 || lower.length > 16384) { throw new Error('not an offer'); }
  const out: number[] = []; let held = 0, bits = 0;
  for (const letter of lower.slice(4)) {
    const five = LETTERS.indexOf(letter);
    if (five < 0) { throw new Error('a letter that does not belong'); }
    held = (held << 5 | five) & 0xfff; bits += 5;
    if (bits >= 8) { bits -= 8; out.push(held >> bits & 255); }
  }
  if (bits >= 5 || (held & (1 << bits) - 1) !== 0) { throw new Error('cut off'); }
  return Uint8Array.from(out);
}

/** Every field in order. The standard wants them rising and each one whole. */
function fields(bytes: Uint8Array): Map<number, Uint8Array> {
  const found = new Map<number, Uint8Array>(); let at = 0, last = -1;
  const take = (n: number): Uint8Array => { if (n > bytes.length - at) { throw new Error('cut off'); } at += n; return bytes.subarray(at - n, at); };
  const size = (): number => {
    const first = take(1)[0];
    if (first < 0xfd) { return first; }
    const wide = first === 0xfd ? 2 : first === 0xfe ? 4 : 8, n = whole(take(wide), wide);
    if (n > 0xffffffffn || n < (wide === 2 ? 0xfdn : wide === 4 ? 0x10000n : 0x100000000n)) { throw new Error('a size that cannot be'); }
    return Number(n);
  };
  while (at < bytes.length) {
    const type = size(), value = take(size());
    if (type <= last || type === 0 || type > 79 && type < 1_000_000_000 || type > 1_999_999_999) { throw new Error('fields out of order'); }
    found.set(type, value); last = type;
  }
  return found;
}

function whole(value: Uint8Array, most = 8): bigint {
  if (value.length > most) { throw new Error('a number too long'); }
  return value.reduce((n, b) => n << 8n | BigInt(b), 0n);
}
/** A shortened number may not start with an empty byte. */
function short(value: Uint8Array | undefined): bigint | null {
  if (!value) { return null; }
  if (value[0] === 0) { throw new Error('a number with a spare zero'); }
  return whole(value);
}
const words = (value: Uint8Array | undefined): string | null => value ? new TextDecoder('utf-8', { fatal: true }).decode(value) : null;

/** The offer in plain facts, or null when this is not a whole, valid offer. */
export function readOffer(pasted: string): ReadOffer | null {
  try {
    const text = findOffer(pasted), f = fields(toBytes(text));
    const amount = short(f.get(8)), currency = words(f.get(6)), what = words(f.get(10)), key = f.get(22), paths = f.get(16), chains = f.get(2), ends = short(f.get(14));
    if (amount !== null && what === null || currency !== null && (amount === null || !/^[A-Z]{3}$/.test(currency)) || !key && !paths) { return null; }
    if (amount === 0n || key && (key.length !== 33 || ![2, 3].includes(key[0])) || paths && !paths.length || chains && (!chains.length || chains.length % 32)) { return null; }
    return {
      text, what, who: words(f.get(18)), amount, currency, most: short(f.get(20)),
      endsAt: ends === null || ends > 8_640_000_000_000n ? null : Number(ends) * 1000,
      hidden: !!paths,
      chains: chains ? Array.from({ length: chains.length / 32 }, (_, i) => hex(chains.subarray(i * 32, i * 32 + 32))) : [CHAINS['mainnet']],
      newer: [...f.keys()].some((type) => type % 2 === 0 && !KNOWN.includes(type)) || !!f.get(12)?.some((b) => (b & 0x55) !== 0),
    };
  } catch { return null; }
}

/** What it costs, in words. Cents of a currency we do not know stay a plain number. */
export function priceOf(o: Pick<ReadOffer, 'amount' | 'currency'>): string {
  if (o.amount === null) { return $localize`:@@mempool.offer.you-choose:You choose`; }
  if (o.currency) {
    try {
      const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: o.currency }).resolvedOptions().maximumFractionDigits ?? 2;
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: o.currency }).format(Number(o.amount) / 10 ** digits);
    } catch { return o.amount + ' ' + o.currency; }
  }
  const sats = o.amount / 1000n, rest = String(o.amount % 1000n).padStart(3, '0').replace(/0+$/, '');
  return sats.toLocaleString('en-US') + (rest ? '.' + rest : '') + (o.amount === 1000n ? ' sat' : ' sats');
}

/** Can it be paid? The one thing to know first. */
export function offerSays(o: ReadOffer, network: string, now: number): { good: boolean; says: string } {
  if (o.endsAt !== null && o.endsAt <= now) { return { good: false, says: $localize`:@@mempool.offer.has-ended:This offer has ended` }; }
  if (!o.chains.includes(CHAINS[network || 'mainnet'])) { return { good: false, says: $localize`:@@mempool.offer.other-net:This offer is for another network` }; }
  return o.newer ? { good: false, says: $localize`:@@mempool.offer.too-old:Your wallet may be too old for this offer` } : { good: true, says: $localize`:@@mempool.offer.is-open:This offer is open` };
}

/** What someone pasted when it is not an offer, so we can say where it belongs. */
export function insteadOfOffer(pasted: string): string {
  const t = pasted.trim().toLowerCase().replace(/^lightning:/, '');
  return /^ln(bc|tb)/.test(t) ? $localize`:@@mempool.offer.i-invoice:This is an invoice, for one payment. An offer starts with lno1.`
    : /^lnurl1/.test(t) ? $localize`:@@mempool.offer.i-lnurl:This is an LNURL. An offer starts with lno1.`
      : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) ? $localize`:@@mempool.offer.i-address:This is a Lightning address. An offer starts with lno1.`
        : $localize`:@@mempool.offer.i-part:This is not a whole offer. Copy it again.`;
}
