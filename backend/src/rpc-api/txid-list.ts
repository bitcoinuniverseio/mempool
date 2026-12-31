const START = Buffer.from('{"result":["');
const QUOTE = 0x22, COMMA = 0x2c;
/** A txid as text is 64 bytes: 16 words. */
const WORDS = 16;
/** `,"` + txid + `"` */
const STRIDE = 67;

/**
 * Every txid the node listed lately, found by the bytes of its text.
 *
 * Two answers in a row name nearly the same transactions. Handing out the same strings again
 * keeps a full mempool from leaving 180,000 new ones behind on every poll, and a string that is
 * already the key of a map is also found much faster in it.
 */
class KnownTxids {
  private txids: string[] = [];
  /** Signed, because V8 allocates a number above 2^31. */
  private words = new Int32Array(1024 * WORDS);
  /** Open addressing: place in txids plus one, or 0. Always at least half empty. */
  private slots = new Uint32Array(4096);

  /** The string for the 64 bytes at `at`, or undefined when they are not a txid. */
  public read(view: DataView, bytes: Buffer, at: number): string | undefined {
    const first = view.getInt32(at), second = view.getInt32(at + 4);
    const mask = this.slots.length - 1;
    let slot = hash(first, second) & mask;
    for (let place = this.slots[slot]; place !== 0; place = this.slots[slot]) {
      const from = (place - 1) * WORDS;
      if (this.words[from] === first && this.words[from + 1] === second) {
        let word = 2;
        while (word < WORDS && this.words[from + word] === view.getInt32(at + word * 4)) { word++; }
        if (word === WORDS) { return this.txids[place - 1]; }
      }
      slot = (slot + 1) & mask;
    }
    const txid = bytes.toString('latin1', at, at + 64);
    if (!/^[0-9a-f]{64}$/.test(txid)) { return undefined; }
    this.add(txid, (word) => view.getInt32(at + word * 4));
    return txid;
  }

  /** Forgets what the node no longer lists once that is more than what it lists. */
  public trim(current: string[]): void {
    if (this.txids.length <= 2 * current.length + 1024) { return; }
    const bytes = Buffer.alloc(64);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    this.txids = [];
    this.words = new Int32Array(1024 * WORDS);
    this.slots = new Uint32Array(4096);
    for (const txid of current) {
      bytes.write(txid, 'latin1');
      this.read(view, bytes, 0);
    }
  }

  private add(txid: string, word: (index: number) => number): void {
    const place = this.txids.length;
    if ((place + 1) * WORDS > this.words.length) {
      const words = new Int32Array(this.words.length * 2);
      words.set(this.words);
      this.words = words;
    }
    for (let i = 0; i < WORDS; i++) { this.words[place * WORDS + i] = word(i); }
    this.txids.push(txid);
    if (this.txids.length * 2 > this.slots.length) {
      this.slots = new Uint32Array(this.slots.length * 2);
      for (let i = 0; i < this.txids.length; i++) { this.claim(i); }
    } else {
      this.claim(place);
    }
  }

  private claim(place: number): void {
    const mask = this.slots.length - 1;
    let slot = hash(this.words[place * WORDS], this.words[place * WORDS + 1]) & mask;
    while (this.slots[slot] !== 0) { slot = (slot + 1) & mask; }
    this.slots[slot] = place + 1;
  }
}

function hash(first: number, second: number): number {
  const mixed = Math.imul(first ^ Math.imul(second, 0x9e3779b1), 0x85ebca6b);
  return mixed ^ (mixed >>> 15);
}

const known = new KnownTxids();
let expected = 0;

/**
 * Reads the node's answer to a plain `getrawmempool` while it arrives.
 *
 * Parsing 12 MB in one go holds the main thread, and its copies (the parts, the joined body, the
 * text) make the garbage collector go through the whole heap every few seconds. This takes the
 * txids out of each part and keeps nothing else. Whatever does not look like the usual answer is
 * left to JSON.parse, so the result is always the one JSON.parse would have given.
 */
export class TxidListReader {
  /** As long as the last answer, so that it need not grow again and again. */
  private txids: string[] = new Array(expected);
  private count = 0;
  private started = false;
  private rest: Buffer[] | null = null;
  /** The start of an entry that the next part completes. */
  private carry: Buffer = Buffer.alloc(0);

  public push(chunk: Buffer): void {
    if (this.rest) {
      this.rest.push(Buffer.from(chunk));
      return;
    }
    if (!this.carry.length) {
      this.read(chunk);
      return;
    }
    // Joins one entry, not the whole part: V8 answers every large buffer with a step of garbage
    // collection once enough of them wait to be freed.
    const missing = (this.started ? STRIDE : START.length) - this.carry.length;
    this.read(Buffer.concat([this.carry, chunk.subarray(0, missing)]));
    if (chunk.length > missing) {
      this.push(chunk.subarray(missing));
    }
  }

  private read(bytes: Buffer): void {
    let at = 0;
    if (!this.started) {
      if (bytes.length < START.length) {
        this.carry = Buffer.from(bytes);
        return;
      }
      if (!bytes.subarray(0, START.length).equals(START)) {
        this.rest = [Buffer.from(bytes)];
        return;
      }
      this.started = true;
      // Stands for the comma that every txid but the first has.
      at = START.length - 2;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    for (; at + STRIDE <= bytes.length; at += STRIDE) {
      const comma = bytes[at] === COMMA || this.count === 0;
      const txid = comma && bytes[at + 1] === QUOTE && bytes[at + 66] === QUOTE ? known.read(view, bytes, at + 2) : undefined;
      if (txid === undefined) {
        this.leave(bytes.subarray(at));
        return;
      }
      this.txids[this.count++] = txid;
    }
    this.carry = Buffer.from(bytes.subarray(at));
  }

  /** The whole answer, as JSON.parse would give it. Throws like it too. */
  public finish(): any {
    if (!this.rest) {
      this.leave(this.carry);
    }
    const answer = JSON.parse(Buffer.concat(this.rest as Buffer[]).toString('utf8'));
    if (this.count) {
      this.txids.length = this.count;
      expected = this.count;
      known.trim(this.txids);
      // The first entry only stands for the txids already read.
      for (let i = 1; i < answer.result.length; i++) {
        this.txids.push(answer.result[i]);
      }
      answer.result = this.txids;
    }
    return answer;
  }

  private leave(bytes: Buffer): void {
    // Before the first txid nothing was taken out: what is left starts at the bracket of the list.
    const before = this.count ? '{"result":[0' : this.started ? '{"result":' : '';
    this.rest = [Buffer.from(before), Buffer.from(bytes)];
  }
}

/** The plain list of txids: neither the verbose form nor the one with a sequence number. */
export function asksForTxidList(method: unknown, params: unknown): boolean {
  return method === 'getrawmempool' && (!Array.isArray(params) || params.every(param => param === false));
}
