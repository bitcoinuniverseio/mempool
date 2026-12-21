import { Transaction, Vin, Vout } from '@interfaces/electrs.interface';

export type TransactionFeeKind = 'coinbase' | 'known' | 'zero' | 'unknown';

export interface TransactionFeeEvidence {
  readonly kind: TransactionFeeKind;
  readonly feeSats: number | null;
  readonly feePerVsize: number | null;
  readonly hasCompleteInputs: boolean;
  readonly hasCompleteOutputs: boolean;
  readonly totalInputSats: bigint | null;
  readonly totalOutputSats: bigint | null;
  readonly source: 'coinbase' | 'explicit-verified' | 'explicit-unverified' | 'recomputed-from-prevouts' | 'unavailable';
  readonly reason: string | null;
}

export interface RawTxVerificationResult {
  readonly valid: boolean;
  readonly computedTxid: string | null;
  readonly inputCount: number;
  readonly outputCount: number;
  readonly reason: string | null;
}

const MAX_SUPPLY_SATS = 2_100_000_000_000_000n;
const TXID_HEX_RE = /^[0-9a-f]{64}$/i;
const HEX_BYTES_RE = /^(?:[0-9a-f]{2})+$/i;

function isValidSatAmount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    BigInt(value) <= MAX_SUPPLY_SATS
  );
}

/**
 * Pure, deterministic fee & input/output integrity resolver.
 *
 * - Never fabricates 0 sats when fee or prevout values are absent.
 * - Distinguishes coinbase, proven zero fee, known positive fee, and unknown.
 * - Uses exact BigInt integer arithmetic and verifies parent prevout matches
 *   (txid, vout bounds, value, scriptpubkey) when recovering missing prevouts.
 * - Distinguishes genuine 0-sat outputs (e.g. OP_RETURN) from absent outputs.
 */
export function resolveTransactionFeeEvidence(
  tx: Transaction | null | undefined,
  verifiedParents?: ReadonlyMap<string, Transaction>,
): TransactionFeeEvidence {
  if (!tx) {
    return {
      kind: 'unknown',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs: false,
      hasCompleteOutputs: false,
      totalInputSats: null,
      totalOutputSats: null,
      source: 'unavailable',
      reason: 'Transaction is absent.',
    };
  }

  const hasVinArray = Array.isArray(tx.vin) && tx.vin.length > 0;
  const hasVoutArray = Array.isArray(tx.vout) && tx.vout.length > 0;

  let totalOutputSats: bigint | null = null;
  let hasCompleteOutputs = false;
  if (hasVoutArray) {
    let sum = 0n;
    let allOutputsValid = true;
    for (const out of tx.vout) {
      if (!out || !isValidSatAmount(out.value)) {
        allOutputsValid = false;
        break;
      }
      sum += BigInt(out.value);
    }
    if (allOutputsValid && sum <= MAX_SUPPLY_SATS) {
      totalOutputSats = sum;
      hasCompleteOutputs = true;
    }
  }

  const isCoinbase = hasVinArray && tx.vin.every((v) => v?.is_coinbase === true);
  if (isCoinbase) {
    return {
      kind: 'coinbase',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs: true,
      hasCompleteOutputs,
      totalInputSats: null,
      totalOutputSats,
      source: 'coinbase',
      reason: null,
    };
  }

  const hasMixedCoinbase = hasVinArray && tx.vin.some((v) => v?.is_coinbase === true);
  if (hasMixedCoinbase) {
    return {
      kind: 'unknown',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs: false,
      hasCompleteOutputs,
      totalInputSats: null,
      totalOutputSats,
      source: 'unavailable',
      reason: 'Transaction mixes coinbase and non-coinbase inputs.',
    };
  }

  let totalInputSats: bigint | null = null;
  let hasCompleteInputs = false;
  let parentDisagreement: string | null = null;

  if (hasVinArray) {
    let sum = 0n;
    let allInputsValid = true;
    for (const vin of tx.vin) {
      if (!vin) {
        allInputsValid = false;
        break;
      }
      const parentTx =
        verifiedParents && typeof vin.txid === 'string'
          ? verifiedParents.get(vin.txid.toLowerCase()) ?? verifiedParents.get(vin.txid)
          : undefined;
      const parentOut = resolveVerifiedParentOutput(vin, parentTx);
      if (parentOut === 'disagreement') {
        parentDisagreement = 'Parent transaction output disagrees with input reference or prevout.';
        allInputsValid = false;
        break;
      }

      const inlinePrevout = vin.prevout;
      if (inlinePrevout && parentOut) {
        if (
          (isValidSatAmount(inlinePrevout.value) && inlinePrevout.value !== parentOut.value) ||
          (typeof inlinePrevout.scriptpubkey === 'string' &&
            typeof parentOut.scriptpubkey === 'string' &&
            inlinePrevout.scriptpubkey.toLowerCase() !== parentOut.scriptpubkey.toLowerCase())
        ) {
          parentDisagreement = 'Inline prevout disagrees with verified parent output.';
          allInputsValid = false;
          break;
        }
      }

      const value = parentOut?.value ?? (inlinePrevout && isValidSatAmount(inlinePrevout.value) ? inlinePrevout.value : null);
      if (value === null) {
        allInputsValid = false;
        break;
      }
      sum += BigInt(value);
    }
    if (allInputsValid && sum <= MAX_SUPPLY_SATS) {
      totalInputSats = sum;
      hasCompleteInputs = true;
    }
  }

  if (parentDisagreement) {
    return {
      kind: 'unknown',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs: false,
      hasCompleteOutputs,
      totalInputSats: null,
      totalOutputSats,
      source: 'unavailable',
      reason: parentDisagreement,
    };
  }

  const vsize =
    typeof tx.weight === 'number' && Number.isFinite(tx.weight) && tx.weight > 0
      ? tx.weight / 4
      : null;
  const hasExplicitFee = tx.fee !== undefined && tx.fee !== null;
  const explicitFeeValid = hasExplicitFee && isValidSatAmount(tx.fee);

  if (hasExplicitFee && !explicitFeeValid) {
    return {
      kind: 'unknown',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs,
      hasCompleteOutputs,
      totalInputSats,
      totalOutputSats,
      source: 'unavailable',
      reason: 'Transaction fee field is malformed or out of range.',
    };
  }

  const computedFee =
    hasCompleteInputs && hasCompleteOutputs && totalInputSats !== null && totalOutputSats !== null
      ? totalInputSats - totalOutputSats
      : null;

  if (computedFee !== null && computedFee < 0n) {
    return {
      kind: 'unknown',
      feeSats: null,
      feePerVsize: null,
      hasCompleteInputs,
      hasCompleteOutputs,
      totalInputSats,
      totalOutputSats,
      source: 'unavailable',
      reason: 'Output sum exceeds input sum.',
    };
  }

  if (explicitFeeValid && computedFee !== null) {
    if (BigInt(tx.fee) !== computedFee) {
      return {
        kind: 'unknown',
        feeSats: null,
        feePerVsize: null,
        hasCompleteInputs,
        hasCompleteOutputs,
        totalInputSats,
        totalOutputSats,
        source: 'unavailable',
        reason: 'Reported fee disagrees with exact input minus output sum.',
      };
    }
    const feeSats = Number(computedFee);
    return {
      kind: feeSats === 0 ? 'zero' : 'known',
      feeSats,
      feePerVsize: vsize ? feeSats / vsize : null,
      hasCompleteInputs,
      hasCompleteOutputs,
      totalInputSats,
      totalOutputSats,
      source: 'explicit-verified',
      reason: null,
    };
  }

  if (!hasExplicitFee && computedFee !== null) {
    const feeSats = Number(computedFee);
    return {
      kind: feeSats === 0 ? 'zero' : 'known',
      feeSats,
      feePerVsize: vsize ? feeSats / vsize : null,
      hasCompleteInputs,
      hasCompleteOutputs,
      totalInputSats,
      totalOutputSats,
      source: 'recomputed-from-prevouts',
      reason: null,
    };
  }

  if (explicitFeeValid) {
    // Fee was explicitly supplied by the API, though inputs/outputs were incomplete.
    // Never treat an unverified explicit 0 as proven zero when inputs or outputs are absent.
    if (tx.fee === 0 && (!hasCompleteInputs || !hasCompleteOutputs)) {
      return {
        kind: 'unknown',
        feeSats: null,
        feePerVsize: null,
        hasCompleteInputs,
        hasCompleteOutputs,
        totalInputSats,
        totalOutputSats,
        source: 'unavailable',
        reason: 'Zero fee cannot be verified without complete input and output amounts.',
      };
    }
    return {
      kind: tx.fee === 0 ? 'zero' : 'known',
      feeSats: tx.fee,
      feePerVsize: vsize ? tx.fee / vsize : null,
      hasCompleteInputs,
      hasCompleteOutputs,
      totalInputSats,
      totalOutputSats,
      source: 'explicit-unverified',
      reason: null,
    };
  }

  return {
    kind: 'unknown',
    feeSats: null,
    feePerVsize: null,
    hasCompleteInputs,
    hasCompleteOutputs,
    totalInputSats,
    totalOutputSats,
    source: 'unavailable',
    reason: 'Fee is absent and complete parent prevouts or outputs are unavailable.',
  };
}

function resolveVerifiedParentOutput(
  vin: Vin,
  parentTx: Transaction | undefined,
): Vout | null | 'disagreement' {
  if (!parentTx) {
    return null;
  }
  if (
    typeof vin.txid !== 'string' ||
    !TXID_HEX_RE.test(vin.txid) ||
    typeof parentTx.txid !== 'string' ||
    parentTx.txid.toLowerCase() !== vin.txid.toLowerCase()
  ) {
    return 'disagreement';
  }
  if (
    !Number.isSafeInteger(vin.vout) ||
    vin.vout < 0 ||
    !Array.isArray(parentTx.vout) ||
    vin.vout >= parentTx.vout.length
  ) {
    return 'disagreement';
  }
  const out = parentTx.vout[vin.vout];
  if (!out || !isValidSatAmount(out.value)) {
    return 'disagreement';
  }
  return out;
}

/**
 * Returns unique non-coinbase parent txids needed to recover missing prevout values.
 * Bounded to maxParents to prevent unbounded RPC/HTTP fan-out.
 */
export function listMissingPrevoutParentTxids(
  tx: Transaction | null | undefined,
  maxParents = 16,
): string[] {
  if (!tx || !Array.isArray(tx.vin) || tx.vin.length === 0) {
    return [];
  }
  if (tx.vin.every((v) => v?.is_coinbase === true)) {
    return [];
  }
  const missing = new Set<string>();
  for (const vin of tx.vin) {
    if (!vin || vin.is_coinbase) {
      continue;
    }
    if (vin.prevout && isValidSatAmount(vin.prevout.value)) {
      continue;
    }
    if (typeof vin.txid === 'string' && TXID_HEX_RE.test(vin.txid)) {
      missing.add(vin.txid.toLowerCase());
      if (missing.size > maxParents) {
        return [];
      }
    } else {
      return [];
    }
  }
  return Array.from(missing);
}

/**
 * Applies verified parent prevouts onto a shallow clone of tx inputs without
 * mutating inputs whose parent disagreed.
 */
export function applyVerifiedParentPrevouts(
  tx: Transaction,
  verifiedParents: ReadonlyMap<string, Transaction>,
): Transaction {
  if (!Array.isArray(tx.vin)) {
    return tx;
  }
  const nextVin = tx.vin.map((vin) => {
    if (!vin || vin.is_coinbase || (vin.prevout && isValidSatAmount(vin.prevout.value))) {
      return vin;
    }
    const parentTx =
      typeof vin.txid === 'string'
        ? verifiedParents.get(vin.txid.toLowerCase()) ?? verifiedParents.get(vin.txid)
        : undefined;
    const out = resolveVerifiedParentOutput(vin, parentTx);
    if (!out || out === 'disagreement') {
      return vin;
    }
    return {
      ...vin,
      prevout: { ...out },
    };
  });
  return { ...tx, vin: nextVin };
}

// ---------------------------------------------------------------------------
// Pure-JS SHA-256 + Bitcoin raw transaction verifier (legacy + SegWit)
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256(bytes: Uint8Array): Uint8Array {
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function readVarInt(bytes: Uint8Array, offset: number): { value: number; next: number } | null {
  if (offset >= bytes.length) {return null;}
  const first = bytes[offset];
  if (first < 0xfd) {return { value: first, next: offset + 1 };}
  if (first === 0xfd && offset + 3 <= bytes.length) {
    return { value: bytes[offset + 1] | (bytes[offset + 2] << 8), next: offset + 3 };
  }
  if (first === 0xfe && offset + 5 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset + 1, 4);
    return { value: view.getUint32(0, true), next: offset + 5 };
  }
  return null;
}

/**
 * Reconstructs transaction identity, inputs, and outputs from raw Bitcoin
 * transaction hex and verifies agreement with expectedTxid and parsed tx fields.
 * Rejects txid, count, value, script, or parent reference disagreements.
 */
export function verifyRawTransactionBytes(
  rawHex: string,
  expectedTxid: string,
  tx?: Transaction | null,
): RawTxVerificationResult {
  const fail = (reason: string, computedTxid: string | null = null): RawTxVerificationResult => ({
    valid: false,
    computedTxid,
    inputCount: 0,
    outputCount: 0,
    reason,
  });

  if (typeof rawHex !== 'string' || !HEX_BYTES_RE.test(rawHex) || rawHex.length < 20) {
    return fail('Malformed raw transaction hex.');
  }
  if (typeof expectedTxid !== 'string' || !TXID_HEX_RE.test(expectedTxid)) {
    return fail('Invalid expected txid.');
  }

  const bytes = hexToBytes(rawHex);
  if (bytes.length < 10) {
    return fail('Raw transaction bytes too short.');
  }

  let cursor = 4; // version
  let segwit = false;
  if (bytes[cursor] === 0x00 && bytes[cursor + 1] === 0x01) {
    segwit = true;
    cursor += 2;
  }

  const nonWitnessParts: Uint8Array[] = [bytes.subarray(0, 4)];
  const bodyStart = cursor;

  const vinCountRes = readVarInt(bytes, cursor);
  if (!vinCountRes || vinCountRes.value < 1) {
    return fail('Invalid raw transaction input count.');
  }
  cursor = vinCountRes.next;
  const parsedInputs: { txid: string; vout: number }[] = [];

  for (let i = 0; i < vinCountRes.value; i++) {
    if (cursor + 36 > bytes.length) {return fail('Truncated raw transaction input.');}
    const prevHashRev = new Uint8Array(bytes.subarray(cursor, cursor + 32)).reverse();
    const prevTxid = bytesToHex(prevHashRev);
    const voutView = new DataView(bytes.buffer, bytes.byteOffset + cursor + 32, 4);
    const prevVout = voutView.getUint32(0, true);
    cursor += 36;
    const scriptLen = readVarInt(bytes, cursor);
    if (!scriptLen || cursor + scriptLen.next - cursor + scriptLen.value + 4 > bytes.length) {
      return fail('Truncated raw transaction input script.');
    }
    cursor = scriptLen.next + scriptLen.value + 4; // scriptSig + sequence
    parsedInputs.push({ txid: prevTxid, vout: prevVout });
  }

  const voutCountRes = readVarInt(bytes, cursor);
  if (!voutCountRes || voutCountRes.value < 1) {
    return fail('Invalid raw transaction output count.');
  }
  cursor = voutCountRes.next;
  const parsedOutputs: { value: bigint; scriptpubkey: string }[] = [];

  for (let i = 0; i < voutCountRes.value; i++) {
    if (cursor + 8 > bytes.length) {return fail('Truncated raw transaction output value.');}
    const view = new DataView(bytes.buffer, bytes.byteOffset + cursor, 8);
    const lo = BigInt(view.getUint32(0, true));
    const hi = BigInt(view.getUint32(4, true));
    const val = (hi << 32n) | lo;
    cursor += 8;
    const scriptLen = readVarInt(bytes, cursor);
    if (!scriptLen || scriptLen.next + scriptLen.value > bytes.length) {
      return fail('Truncated raw transaction output script.');
    }
    const scriptHex = bytesToHex(bytes.subarray(scriptLen.next, scriptLen.next + scriptLen.value));
    cursor = scriptLen.next + scriptLen.value;
    parsedOutputs.push({ value: val, scriptpubkey: scriptHex });
  }

  const bodyEnd = cursor;
  nonWitnessParts.push(bytes.subarray(bodyStart, bodyEnd));

  if (segwit) {
    for (let i = 0; i < parsedInputs.length; i++) {
      const stackCount = readVarInt(bytes, cursor);
      if (!stackCount) {return fail('Truncated witness stack.');}
      cursor = stackCount.next;
      for (let item = 0; item < stackCount.value; item++) {
        const itemLen = readVarInt(bytes, cursor);
        if (!itemLen || itemLen.next + itemLen.value > bytes.length) {
          return fail('Truncated witness item.');
        }
        cursor = itemLen.next + itemLen.value;
      }
    }
  }

  if (cursor + 4 !== bytes.length) {
    return fail('Trailing or missing locktime bytes in raw transaction.');
  }
  nonWitnessParts.push(bytes.subarray(cursor, cursor + 4));

  const totalLen = nonWitnessParts.reduce((s, p) => s + p.length, 0);
  const stripped = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of nonWitnessParts) {
    stripped.set(part, pos);
    pos += part.length;
  }

  const hash1 = sha256(stripped);
  const hash2 = sha256(hash1);
  const computedTxid = bytesToHex(new Uint8Array(hash2).reverse());

  if (computedTxid !== expectedTxid.toLowerCase()) {
    return fail('Raw transaction double-SHA256 txid disagrees with expected txid.', computedTxid);
  }

  if (tx) {
    if (!Array.isArray(tx.vin) || tx.vin.length !== parsedInputs.length) {
      return fail('Transaction input count disagrees with raw bytes.', computedTxid);
    }
    if (!Array.isArray(tx.vout) || tx.vout.length !== parsedOutputs.length) {
      return fail('Transaction output count disagrees with raw bytes.', computedTxid);
    }
    for (let i = 0; i < parsedInputs.length; i++) {
      const vin = tx.vin[i];
      if (!vin?.is_coinbase) {
        if (
          typeof vin?.txid !== 'string' ||
          vin.txid.toLowerCase() !== parsedInputs[i].txid ||
          vin.vout !== parsedInputs[i].vout
        ) {
          return fail(`Input #${i} parent outpoint disagrees with raw bytes.`, computedTxid);
        }
      }
    }
    for (let i = 0; i < parsedOutputs.length; i++) {
      const out = tx.vout[i];
      if (!out || !isValidSatAmount(out.value) || BigInt(out.value) !== parsedOutputs[i].value) {
        return fail(`Output #${i} value disagrees with raw bytes.`, computedTxid);
      }
      if (
        typeof out.scriptpubkey === 'string' &&
        out.scriptpubkey.toLowerCase() !== parsedOutputs[i].scriptpubkey
      ) {
        return fail(`Output #${i} script disagrees with raw bytes.`, computedTxid);
      }
    }
  }

  return {
    valid: true,
    computedTxid,
    inputCount: parsedInputs.length,
    outputCount: parsedOutputs.length,
    reason: null,
  };
}
