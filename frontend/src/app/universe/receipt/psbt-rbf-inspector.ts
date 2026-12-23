import { OutpointVerdictDocument } from '@app/universe/universe.types';

export type PsbtInspectionStatus =
  | 'SAFE_LOCAL_CHECK'
  | 'HOLD_ASSET_AT_RISK'
  | 'ASSET_CHECK_INCOMPLETE'
  | 'BLOCKED_MISSING_PREVOUTS'
  | 'FEE_LEAKAGE_WARNING'
  | 'PARSE_ERROR';

export interface PsbtParsedInput {
  index: number;
  txid: string;
  vout: number;
  sequence: number;
  signalsRbf: boolean;
  prevoutValueSats: bigint | null;
  prevoutKnown: boolean;
}

export interface PsbtParsedOutput {
  index: number;
  valueSats: bigint;
  scriptHex: string;
  isOpReturn: boolean;
  isRunestone: boolean;
}

export interface PsbtInspectionFinding {
  code:
    | 'MISSING_PREVOUT_VALUES'
    | 'ASSET_INPUT_AT_RISK'
    | 'UNVERIFIED_INPUT_OUTPOINT'
    | 'RUNESTONE_POINTER_RISK'
    | 'FEE_LEAKAGE_HIGH'
    | 'SAT_OFFSET_SHIFT_RISK'
    | 'RBF_SIGNALING_ACTIVE';
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface PsbtInspectionResult {
  status: PsbtInspectionStatus;
  localOnly: true;
  inputCount: number;
  outputCount: number;
  inputs: PsbtParsedInput[];
  outputs: PsbtParsedOutput[];
  totalInputSats: string | null;
  totalOutputSats: string;
  impliedFeeSats: string | null;
  hasRunestone: boolean;
  missingPrevoutCount: number;
  findings: PsbtInspectionFinding[];
  errorMessage: string | null;
}

class ByteReader {
  offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  remaining(): number {
    return this.bytes.length - this.offset;
  }

  readU8(): number {
    if (this.offset + 1 > this.bytes.length) {throw new Error('Unexpected EOF reading u8');}
    return this.bytes[this.offset++];
  }

  readU32LE(): number {
    if (this.offset + 4 > this.bytes.length) {throw new Error('Unexpected EOF reading u32');}
    const v =
      (this.bytes[this.offset]) |
      (this.bytes[this.offset + 1] << 8) |
      (this.bytes[this.offset + 2] << 16) |
      (this.bytes[this.offset + 3] << 24);
    this.offset += 4;
    return v >>> 0;
  }

  readU64LE(): bigint {
    if (this.offset + 8 > this.bytes.length) {throw new Error('Unexpected EOF reading u64');}
    let result = 0n;
    for (let i = 0; i < 8; i++) {
      result |= BigInt(this.bytes[this.offset + i]) << BigInt(i * 8);
    }
    this.offset += 8;
    return result;
  }

  readCompactSize(): number {
    const first = this.readU8();
    if (first < 0xfd) {return first;}
    if (first === 0xfd) {
      const lo = this.readU8();
      const hi = this.readU8();
      return lo | (hi << 8);
    }
    if (first === 0xfe) {
      return this.readU32LE();
    }
    const big = this.readU64LE();
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('CompactSize exceeds safe integer');
    }
    return Number(big);
  }

  readBytes(len: number): Uint8Array {
    if (len < 0 || this.offset + len > this.bytes.length) {
      throw new Error(`Unexpected EOF reading ${len} bytes`);
    }
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function reverseHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = bytes.length - 1; i >= 0; i--) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function decodeHexOrBase64(raw: string): Uint8Array {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned) {throw new Error('Paste a base64 or hex unsigned PSBT.');}
  if (/^[0-9a-fA-F]+$/.test(cleaned) && cleaned.length % 2 === 0) {
    const out = new Uint8Array(cleaned.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function parseUnsignedTx(txBytes: Uint8Array): {
  inputs: Array<{ txid: string; vout: number; sequence: number }>;
  outputs: PsbtParsedOutput[];
} {
  const r = new ByteReader(txBytes);
  r.readU32LE(); // version
  const markerCheck = r.readCompactSize();
  // Unsigned BIP-174 global tx must not carry segwit marker/flag, but guard anyway.
  let inputCount = markerCheck;
  if (markerCheck === 0 && r.remaining() > 0) {
    const flag = r.readU8();
    if (flag !== 1) {throw new Error('Invalid segwit flag in PSBT transaction');}
    inputCount = r.readCompactSize();
  }
  const inputs: Array<{ txid: string; vout: number; sequence: number }> = [];
  for (let i = 0; i < inputCount; i++) {
    const prevHash = r.readBytes(32);
    const vout = r.readU32LE();
    const scriptLen = r.readCompactSize();
    r.readBytes(scriptLen);
    const sequence = r.readU32LE();
    inputs.push({ txid: reverseHex(prevHash), vout, sequence });
  }
  const outputCount = r.readCompactSize();
  const outputs: PsbtParsedOutput[] = [];
  for (let i = 0; i < outputCount; i++) {
    const valueSats = r.readU64LE();
    const scriptLen = r.readCompactSize();
    const script = r.readBytes(scriptLen);
    const scriptHex = bytesToHex(script);
    const isOpReturn = script.length > 0 && script[0] === 0x6a;
    const isRunestone = script.length >= 2 && script[0] === 0x6a && script[1] === 0x5d;
    outputs.push({
      index: i,
      valueSats,
      scriptHex,
      isOpReturn,
      isRunestone,
    });
  }
  return { inputs, outputs };
}

function extractPrevoutValueFromNonWitnessTx(txBytes: Uint8Array, vout: number): bigint | null {
  try {
    const parsed = parseUnsignedTx(txBytes);
    return parsed.outputs[vout]?.valueSats ?? null;
  } catch {
    return null;
  }
}

/**
 * Pure client-side BIP-174 unsigned PSBT & RBF replacement safety inspector.
 * Never uploads bytes, never persists private data, and never broadcasts.
 */
export function inspectUnsignedPsbtLocally(
  rawPsbt: string,
  knownVerdicts: ReadonlyMap<string, OutpointVerdictDocument> = new Map(),
  baselineFeeSats?: bigint | null,
): PsbtInspectionResult {
  try {
    const bytes = decodeHexOrBase64(rawPsbt);
    // BIP-174 magic: 0x70 0x73 0x62 0x74 0xff ("psbt\xff")
    if (
      bytes.length < 6 ||
      bytes[0] !== 0x70 ||
      bytes[1] !== 0x73 ||
      bytes[2] !== 0x62 ||
      bytes[3] !== 0x74 ||
      bytes[4] !== 0xff
    ) {
      throw new Error('Input does not start with BIP-174 PSBT magic bytes (psbt\\xff).');
    }

    const r = new ByteReader(bytes);
    r.readBytes(5); // magic

    // Global map
    let unsignedTxBytes: Uint8Array | null = null;
    while (r.remaining() > 0) {
      const keyLen = r.readCompactSize();
      if (keyLen === 0) {break;}
      const key = r.readBytes(keyLen);
      const valLen = r.readCompactSize();
      const val = r.readBytes(valLen);
      if (key[0] === 0x00 && key.length === 1) {
        unsignedTxBytes = val;
      }
    }

    if (!unsignedTxBytes) {
      throw new Error('PSBT global map is missing the unsigned transaction (key 0x00).');
    }

    const parsedTx = parseUnsignedTx(unsignedTxBytes);
    const inputs: PsbtParsedInput[] = [];

    // Per-input maps
    for (let i = 0; i < parsedTx.inputs.length; i++) {
      let prevoutValueSats: bigint | null = null;
      while (r.remaining() > 0) {
        const keyLen = r.readCompactSize();
        if (keyLen === 0) {break;}
        const key = r.readBytes(keyLen);
        const valLen = r.readCompactSize();
        const val = r.readBytes(valLen);
        if (key[0] === 0x01 && key.length === 1 && val.length >= 8) {
          // PSBT_IN_WITNESS_UTXO: 8-byte LE value + scriptPubKey
          const vr = new ByteReader(val);
          prevoutValueSats = vr.readU64LE();
        } else if (key[0] === 0x00 && key.length === 1 && prevoutValueSats === null) {
          // PSBT_IN_NON_WITNESS_UTXO: full previous transaction
          prevoutValueSats = extractPrevoutValueFromNonWitnessTx(val, parsedTx.inputs[i].vout);
        }
      }
      const rawIn = parsedTx.inputs[i];
      inputs.push({
        index: i,
        txid: rawIn.txid,
        vout: rawIn.vout,
        sequence: rawIn.sequence,
        signalsRbf: rawIn.sequence < 0xfffffffe,
        prevoutValueSats,
        prevoutKnown: prevoutValueSats !== null,
      });
    }

    const findings: PsbtInspectionFinding[] = [];
    const missingPrevoutCount = inputs.filter((i) => !i.prevoutKnown).length;
    const totalOutputSats = parsedTx.outputs.reduce((acc, o) => acc + o.valueSats, 0n);
    const hasRunestone = parsedTx.outputs.some((o) => o.isRunestone);
    const anyRbf = inputs.some((i) => i.signalsRbf);

    let totalInputSats: bigint | null = null;
    let impliedFeeSats: bigint | null = null;

    if (missingPrevoutCount > 0) {
      findings.push({
        code: 'MISSING_PREVOUT_VALUES',
        severity: 'error',
        message: `${missingPrevoutCount} of ${inputs.length} input(s) lack witness_utxo or non_witness_utxo prevout values. Confident fee and asset comparison is blocked.`,
      });
    } else {
      totalInputSats = inputs.reduce((acc, i) => acc + (i.prevoutValueSats ?? 0n), 0n);
      impliedFeeSats = totalInputSats - totalOutputSats;
      if (impliedFeeSats < 0n) {
        findings.push({
          code: 'FEE_LEAKAGE_HIGH',
          severity: 'error',
          message: `Outputs exceed inputs by ${(-impliedFeeSats).toString()} sats. Transaction is invalid.`,
        });
      } else {
        const feePct = totalInputSats > 0n ? Number((impliedFeeSats * 10000n) / totalInputSats) / 100 : 0;
        if (impliedFeeSats >= 100_000n || feePct >= 10) {
          findings.push({
            code: 'FEE_LEAKAGE_HIGH',
            severity: 'warning',
            message: `Implied fee is ${impliedFeeSats.toString()} sats (${feePct.toFixed(2)}% of input value). Verify no unintended fee leakage occurred.`,
          });
        }
        if (baselineFeeSats !== undefined && baselineFeeSats !== null && impliedFeeSats > baselineFeeSats * 3n) {
          findings.push({
            code: 'FEE_LEAKAGE_HIGH',
            severity: 'warning',
            message: `Replacement fee (${impliedFeeSats.toString()} sats) is more than 3x the original fee (${baselineFeeSats.toString()} sats).`,
          });
        }
      }
    }

    let hasAssetAtRisk = false;
    let uncheckedInputs = 0;
    for (const input of inputs) {
      const key = `${input.txid}:${input.vout}`;
      const known = knownVerdicts.get(key);
      if (!known) {
        uncheckedInputs += 1;
        findings.push({
          code: 'UNVERIFIED_INPUT_OUTPOINT',
          severity: 'warning',
          message: `Input #${input.index} (${key.slice(0, 14)}...:${input.vout}) has not been checked for assets.`,
        });
        continue;
      }
      if (
        known.verdict === 'HOLD_CONFIRMED_ASSET' ||
        known.verdict === 'HOLD_PENDING_STRUCTURAL_ENVELOPE'
      ) {
        hasAssetAtRisk = true;
        findings.push({
          code: 'ASSET_INPUT_AT_RISK',
          severity: 'error',
          message: `Input #${input.index} (${key.slice(0, 14)}...:${input.vout}) has verdict ${known.verdict}. Recomputing sat offsets or fee-bumping may burn or redirect assets.`,
        });
      } else if (known.verdict === 'UNVERIFIED_LAG_GAP') {
        hasAssetAtRisk = true;
        findings.push({
          code: 'UNVERIFIED_INPUT_OUTPOINT',
          severity: 'error',
          message: `Input #${input.index} (${key.slice(0, 14)}...:${input.vout}) is UNVERIFIED_LAG_GAP. Do not spend or RBF until indexing catches up.`,
        });
      }
    }

    if (hasRunestone) {
      const spendableOutputs = parsedTx.outputs.filter((o) => !o.isOpReturn);
      if (spendableOutputs.length === 0) {
        findings.push({
          code: 'RUNESTONE_POINTER_RISK',
          severity: 'error',
          message: 'PSBT contains a Runestone OP_RETURN (OP_13) with zero non-OP_RETURN spendable outputs; unallocated Runes would burn.',
        });
        hasAssetAtRisk = true;
      } else {
        findings.push({
          code: 'RUNESTONE_POINTER_RISK',
          severity: 'warning',
          message: 'PSBT includes a Runestone OP_RETURN. Changing output order or trimming change in an RBF replacement can shift edict pointers.',
        });
      }
    }

    if (anyRbf) {
      findings.push({
        code: 'RBF_SIGNALING_ACTIVE',
        severity: 'info',
        message: 'One or more inputs signal BIP-125 RBF (nSequence < 0xfffffffe).',
      });
      if (hasAssetAtRisk) {
        findings.push({
          code: 'SAT_OFFSET_SHIFT_RISK',
          severity: 'warning',
          message: 'Fee-bumping a transaction carrying ordinal or inscription inputs shifts sat offsets on change outputs unless change stays after asset outputs.',
        });
      }
    }

    let status: PsbtInspectionStatus = 'SAFE_LOCAL_CHECK';
    if (missingPrevoutCount > 0) {
      status = 'BLOCKED_MISSING_PREVOUTS';
    } else if (hasAssetAtRisk) {
      status = 'HOLD_ASSET_AT_RISK';
    } else if (uncheckedInputs > 0) {
      status = 'ASSET_CHECK_INCOMPLETE';
    } else if (findings.some((f) => f.code === 'FEE_LEAKAGE_HIGH')) {
      status = 'FEE_LEAKAGE_WARNING';
    }

    return {
      status,
      localOnly: true,
      inputCount: inputs.length,
      outputCount: parsedTx.outputs.length,
      inputs,
      outputs: parsedTx.outputs,
      totalInputSats: totalInputSats !== null ? totalInputSats.toString() : null,
      totalOutputSats: totalOutputSats.toString(),
      impliedFeeSats: impliedFeeSats !== null ? impliedFeeSats.toString() : null,
      hasRunestone,
      missingPrevoutCount,
      findings,
      errorMessage: null,
    };
  } catch (err) {
    return {
      status: 'PARSE_ERROR',
      localOnly: true,
      inputCount: 0,
      outputCount: 0,
      inputs: [],
      outputs: [],
      totalInputSats: null,
      totalOutputSats: '0',
      impliedFeeSats: null,
      hasRunestone: false,
      missingPrevoutCount: 0,
      findings: [],
      errorMessage: err instanceof Error ? err.message : 'Unable to parse PSBT.',
    };
  }
}
