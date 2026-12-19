import { createHash } from 'crypto';
import { Transaction, script as btcScript } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';
import {
  PQSB_RULES_REVISION,
  PqsbAttributedEstimate,
  PqsbInputVerificationResult,
  PqsbLayoutId,
  PqsbMethodologyNotice,
  PqsbVerificationChecks,
} from './pqsb.models';

const SIGHASH_ALL = 0x01;
const SECP256K1_HALF_ORDER = BigInt('0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0');
const ESPRESSO_RESEARCH_SOURCE = 'Espresso Systems PQSB research (d021ad90)';
const ESPRESSO_SECURITY_URL =
  'https://github.com/EspressoSystems/PQSB/blob/d021ad902931f606430276268941856df11f1415/pqai-btc-everything/implementation-app/docs/security.md';

export const PQSB_METHODOLOGY_NOTICE: PqsbMethodologyNotice = {
  explorerVerified:
    'Bitcoin Universe Explorer independently verifies each recognized input from owned Bitcoin Core mainnet data: native v0 P2WSH script hash match, exact byte-for-byte witness script layout reconstruction, commitment HASH160 and pin RIPEMD160 openings, exact T signature byte lengths, and all BIP143 secp256k1 ECDSA signature checks bound to the exact spending transaction, input ordinal, and prevout amount.',
  espressoAttribution:
    'Any classical forgery work level (for example, Level 80 or Level 88) is an attributed estimate from Espresso Systems PQSB research for that reproduced layout under their stated assumptions (random-oracle digests, HASH160 preimage resistance, fresh secrets, single use, and a pre-confirmation forgery window). Espresso describes PQSB as experimental and unaudited; quantum search changes the cost model, and formal mathematical results do not certify script security.',
  exclusions:
    'Unknown P2WSH layouts, ordinary P2WSH/multisig scripts, undisclosed locks before spend, and nonstandard Legacy PQSB are excluded from recognized SegWit counts and receive no experimental protocol badge. Funding links are retrospective outpoint links established only after a verified spend reveals the script.',
  references: [
    {
      label: 'Espresso PQSB paper (introspection-pqsb.pdf)',
      url: 'https://github.com/EspressoSystems/PQSB/blob/d021ad902931f606430276268941856df11f1415/Paper/introspection-pqsb.pdf',
    },
    {
      label: 'Espresso SegWit pinned lock docs (pins.md)',
      url: 'https://github.com/EspressoSystems/PQSB/blob/d021ad902931f606430276268941856df11f1415/pqai-btc-everything/implementation-app/docs/pins.md',
    },
    {
      label: 'Espresso earlier P2WSH lock docs (p2wsh.md)',
      url: 'https://github.com/EspressoSystems/PQSB/blob/d021ad902931f606430276268941856df11f1415/pqai-btc-everything/implementation-app/docs/p2wsh.md',
    },
    {
      label: 'Espresso security assumptions (security.md)',
      url: ESPRESSO_SECURITY_URL,
    },
    {
      label: 'BIP141 (Segregated Witness)',
      url: 'https://github.com/bitcoin/bips/blob/master/bip-0141.mediawiki',
    },
    {
      label: 'BIP143 (SegWit v0 Signature Verification)',
      url: 'https://github.com/bitcoin/bips/blob/master/bip-0143.mediawiki',
    },
    {
      label: 'BIP360 (Separate P2MR proposal status)',
      url: 'https://github.com/bitcoin/bips/blob/master/bip-0360.mediawiki',
    },
  ],
};

export interface PqsbProfileSpec {
  readonly id: PqsbLayoutId;
  readonly title: string;
  readonly detail: string;
  readonly commitments: number;
  readonly positions: number;
  readonly pins: number;
  readonly clampLastIndex: boolean;
  readonly expectedArrangementsCutoff: number | null;
  readonly levels: readonly {
    readonly dLengths: readonly number[];
    readonly levelBits: number;
    readonly boundPerTry: string;
  }[];
}

export const PQSB_SEGWIT_PROFILES: readonly PqsbProfileSpec[] = [
  {
    id: 'p2wsh-pins',
    title: 'SegWit PQSB (4-pin P2WSH)',
    detail: '9 positions, 79 commitments, 4 pins',
    commitments: 79,
    positions: 9,
    pins: 4,
    clampLastIndex: false,
    expectedArrangementsCutoff: 120,
    levels: [
      { dLengths: [58, 59, 59, 59, 59, 59, 59, 59, 59], levelBits: 64, boundPerTry: '2^-64.09' },
      { dLengths: [57, 59, 59, 59, 59, 59, 59, 59, 59], levelBits: 72, boundPerTry: '2^-72.09' },
      { dLengths: [56, 59, 59, 59, 59, 59, 59, 59, 59], levelBits: 80, boundPerTry: '2^-80.09' },
      { dLengths: [55, 59, 59, 59, 59, 59, 59, 59, 59], levelBits: 88, boundPerTry: '2^-88.09' },
    ],
  },
  {
    id: 'p2wsh-pins-88',
    title: 'SegWit PQSB (6-pin P2WSH)',
    detail: '8 positions, 88 commitments, 6 pins',
    commitments: 88,
    positions: 8,
    pins: 6,
    clampLastIndex: false,
    expectedArrangementsCutoff: 2,
    levels: [
      { dLengths: [55, 59, 59, 59, 59, 59, 59, 59], levelBits: 87, boundPerTry: '2^-87.00' },
      { dLengths: [55, 58, 59, 59, 59, 59, 59, 59], levelBits: 95, boundPerTry: '2^-95.00' },
    ],
  },
  {
    id: 'p2wsh-nopins-90',
    title: 'SegWit PQSB (unpinned 90)',
    detail: '10 positions, 90 commitments, no clamp',
    commitments: 90,
    positions: 10,
    pins: 0,
    clampLastIndex: false,
    expectedArrangementsCutoff: null,
    levels: [
      { dLengths: [58, 58, 59, 59, 59, 59, 59, 59, 59, 59], levelBits: 64, boundPerTry: '2^-64.21' },
      { dLengths: [58, 58, 58, 59, 59, 59, 59, 59, 59, 59], levelBits: 72, boundPerTry: '2^-72.21' },
      { dLengths: [58, 58, 58, 58, 59, 59, 59, 59, 59, 59], levelBits: 80, boundPerTry: '2^-80.19' },
      { dLengths: [57, 58, 58, 58, 59, 59, 59, 59, 59, 59], levelBits: 88, boundPerTry: '2^-88.19' },
    ],
  },
  {
    id: 'p2wsh-nopins-121',
    title: 'SegWit PQSB (unpinned 121)',
    detail: '9 positions, 121 commitments, no clamp',
    commitments: 121,
    positions: 9,
    pins: 0,
    clampLastIndex: false,
    expectedArrangementsCutoff: null,
    levels: [
      { dLengths: [58, 58, 58, 59, 59, 59, 59, 59, 59], levelBits: 68, boundPerTry: '2^-68.53' },
      { dLengths: [58, 58, 58, 58, 59, 59, 59, 59, 59], levelBits: 76, boundPerTry: '2^-76.53' },
      { dLengths: [57, 58, 58, 58, 59, 59, 59, 59, 59], levelBits: 84, boundPerTry: '2^-84.53' },
      { dLengths: [56, 58, 58, 58, 59, 59, 59, 59, 59], levelBits: 92, boundPerTry: '2^-92.53' },
    ],
  },
  {
    id: 'p2wsh-first',
    title: 'SegWit PQSB (early clamped)',
    detail: '10 positions, 88 commitments, clamp on last index',
    commitments: 88,
    positions: 10,
    pins: 0,
    clampLastIndex: true,
    expectedArrangementsCutoff: null,
    levels: [
      { dLengths: [58, 58, 58, 58, 59, 59, 59, 59, 59, 59], levelBits: 80, boundPerTry: '2^-80.19' },
    ],
  },
];

export const PQSB_PROFILE_BY_ID: Readonly<Record<PqsbLayoutId, PqsbProfileSpec>> =
  PQSB_SEGWIT_PROFILES.reduce((acc, profile) => {
    acc[profile.id] = profile;
    return acc;
  }, {} as Record<PqsbLayoutId, PqsbProfileSpec>);

export interface PqsbInputVerificationRequest {
  network: string;
  rawTxHex?: string | null;
  parsedTx?: Transaction | null;
  vinIndex: number;
  prevoutScriptPubKeyHex?: string | null;
  prevoutValueSats?: number | null;
  witnessHex?: readonly string[] | null;
  scriptSigHex?: string | null;
}

const OP_0 = 0x00;
const OP_1 = 0x51;
const OP_2DROP = 0x6d;
const OP_DROP = 0x75;
const OP_OVER = 0x78;
const OP_PICK = 0x79;
const OP_ROLL = 0x7a;
const OP_SIZE = 0x82;
const OP_EQUALVERIFY = 0x88;
const OP_ADD = 0x93;
const OP_MIN = 0xa3;
const OP_RIPEMD160 = 0xa6;
const OP_HASH160 = 0xa9;
const OP_CODESEPARATOR = 0xab;
const OP_CHECKSIG = 0xac;
const OP_CHECKSIGVERIFY = 0xad;

function sha256(buf: Buffer): Buffer {
  return createHash('sha256').update(buf).digest();
}

function ripemd160(buf: Buffer): Buffer {
  return createHash('ripemd160').update(buf).digest();
}

function hash160(buf: Buffer): Buffer {
  return ripemd160(sha256(buf));
}

function encodeMinimalScriptNumPush(n: number): Buffer {
  if (!Number.isInteger(n) || n < 0 || n > 32767) {
    throw new Error(`Unsupported script number: ${n}`);
  }
  if (n === 0) {
    return Buffer.from([OP_0]);
  }
  if (n >= 1 && n <= 16) {
    return Buffer.from([OP_1 + n - 1]);
  }
  const bytes: number[] = [];
  let v = n;
  while (v > 0) {
    bytes.push(v & 0xff);
    v >>= 8;
  }
  if (bytes[bytes.length - 1] & 0x80) {
    bytes.push(0x00);
  }
  return Buffer.from([bytes.length, ...bytes]);
}

function decodeMinimalNonNegativeScriptNum(buf: Buffer): number | null {
  if (buf.length === 0) {
    return 0;
  }
  if (buf.length > 4) {
    return null;
  }
  const last = buf[buf.length - 1];
  if (last & 0x80) {
    return null; // negative
  }
  if (buf.length > 1 && last === 0 && !(buf[buf.length - 2] & 0x80)) {
    return null; // non-minimal
  }
  let result = 0;
  for (let i = 0; i < buf.length; i++) {
    result |= buf[i] << (8 * i);
  }
  return result;
}

interface ParsedOp {
  offset: number;
  opcode: number;
  data: Buffer | null;
}

function parseScriptStrict(buf: Buffer): { ops: ParsedOp[]; nonPushOpCount: number } | null {
  const ops: ParsedOp[] = [];
  let i = 0;
  let nonPushOpCount = 0;
  while (i < buf.length) {
    const offset = i;
    const opcode = buf[i++];
    if (opcode >= 0x01 && opcode <= 0x4b) {
      if (i + opcode > buf.length) {
        return null;
      }
      const data = buf.subarray(i, i + opcode);
      i += opcode;
      ops.push({ offset, opcode, data });
    } else if (opcode === 0x4c) {
      if (i + 1 > buf.length) {
        return null;
      }
      const len = buf[i++];
      if (i + len > buf.length) {
        return null;
      }
      const data = buf.subarray(i, i + len);
      i += len;
      ops.push({ offset, opcode, data });
    } else if (opcode === 0x4d) {
      if (i + 2 > buf.length) {
        return null;
      }
      const len = buf.readUInt16LE(i);
      i += 2;
      if (i + len > buf.length) {
        return null;
      }
      const data = buf.subarray(i, i + len);
      i += len;
      ops.push({ offset, opcode, data });
    } else if (opcode === 0x4e) {
      if (i + 4 > buf.length) {
        return null;
      }
      const len = buf.readUInt32LE(i);
      i += 4;
      if (i + len > buf.length) {
        return null;
      }
      const data = buf.subarray(i, i + len);
      i += len;
      ops.push({ offset, opcode, data });
    } else {
      if (opcode > 0x60) {
        nonPushOpCount += 1;
      }
      ops.push({ offset, opcode, data: null });
    }
  }
  return { ops, nonPushOpCount };
}

function buildProfileWitnessScript(
  profile: PqsbProfileSpec,
  commitments: readonly Buffer[],
  dLengths: readonly number[],
  ordinaryPubkey: Buffer
): Buffer {
  const parts: Buffer[] = [];
  const N = profile.commitments;
  const h = profile.positions;
  const P = profile.pins;

  for (let idx = 0; idx < N; idx++) {
    parts.push(Buffer.from([0x14]), commitments[idx]);
  }

  for (let i = 0; i < P; i++) {
    parts.push(
      encodeMinimalScriptNumPush(N + 2 * i),
      Buffer.from([OP_PICK, OP_ROLL]),
      encodeMinimalScriptNumPush(N + 2 + 2 * i),
      Buffer.from([OP_PICK, OP_HASH160, OP_EQUALVERIFY]),
      encodeMinimalScriptNumPush(N - 1 + 2 * i),
      Buffer.from([OP_ROLL])
    );
    if (i > 0) {
      parts.push(encodeMinimalScriptNumPush(i), Buffer.from([OP_ADD]));
    }
    parts.push(
      Buffer.from([OP_ROLL]),
      encodeMinimalScriptNumPush(N + 3 + 2 * i),
      Buffer.from([OP_ROLL, OP_RIPEMD160, OP_EQUALVERIFY])
    );
  }

  for (let i = P; i < h; i++) {
    const k = i - P;
    const rollDepth = N + 2 * P + 3 * k;
    parts.push(encodeMinimalScriptNumPush(rollDepth), Buffer.from([OP_ROLL]));
    if (profile.clampLastIndex && i === h - 1) {
      parts.push(encodeMinimalScriptNumPush(N - h), Buffer.from([OP_MIN]));
    }
    parts.push(
      Buffer.from([OP_ROLL]),
      encodeMinimalScriptNumPush(rollDepth + 1),
      Buffer.from([OP_PICK, OP_HASH160, OP_EQUALVERIFY])
    );
  }

  const remaining = N - h - P;
  const twoDrops = Math.floor(remaining / 2);
  if (twoDrops > 0) {
    parts.push(Buffer.alloc(twoDrops, OP_2DROP));
  }
  if (remaining % 2 === 1) {
    parts.push(Buffer.from([OP_DROP]));
  }

  for (let i = 0; i < h; i++) {
    parts.push(
      Buffer.from([OP_OVER, OP_1 + 2, OP_PICK, OP_CHECKSIGVERIFY]),
      Buffer.from([OP_1 + 2, OP_PICK, OP_SIZE]),
      encodeMinimalScriptNumPush(dLengths[i]),
      Buffer.from([OP_EQUALVERIFY]),
      Buffer.from([OP_OVER, OP_CHECKSIGVERIFY, OP_CODESEPARATOR, OP_CHECKSIGVERIFY, OP_CHECKSIGVERIFY])
    );
  }

  parts.push(Buffer.from([ordinaryPubkey.length]), ordinaryPubkey, Buffer.from([OP_CHECKSIG]));
  return Buffer.concat(parts);
}

function isPqsbLikeWitnessScript(ops: readonly ParsedOp[]): boolean {
  let lead20 = 0;
  while (lead20 < ops.length && ops[lead20].opcode === 0x14 && ops[lead20].data?.length === 20) {
    lead20 += 1;
  }
  if (lead20 < 20) {
    return false;
  }
  let codeSeparators = 0;
  let checksigVerifies = 0;
  for (let i = lead20; i < ops.length; i++) {
    if (ops[i].opcode === OP_CODESEPARATOR) {
      codeSeparators += 1;
    } else if (ops[i].opcode === OP_CHECKSIGVERIFY) {
      checksigVerifies += 1;
    }
  }
  return codeSeparators >= 4 && checksigVerifies >= codeSeparators * 4;
}

function isLegacyPqsbLikePrevout(prevoutScriptHex: string): boolean {
  if (prevoutScriptHex.length < 1000) {
    return false;
  }
  const buf = Buffer.from(prevoutScriptHex, 'hex');
  const parsed = parseScriptStrict(buf);
  if (!parsed) {
    return false;
  }
  let hash160Count = 0;
  let codeSepCount = 0;
  for (const op of parsed.ops) {
    if (op.opcode === OP_HASH160) hash160Count += 1;
    if (op.opcode === OP_CODESEPARATOR) codeSepCount += 1;
  }
  return codeSepCount >= 4 && hash160Count >= 4;
}

function extractDLengthsAndPubkey(
  ops: readonly ParsedOp[],
  positions: number
): { dLengths: number[]; ordinaryPubkey: Buffer; codeSepOffsets: number[] } | null {
  if (ops.length < positions * 14 + 2) {
    return null;
  }
  const lastOp = ops[ops.length - 1];
  const pubOp = ops[ops.length - 2];
  if (lastOp.opcode !== OP_CHECKSIG || !pubOp.data || pubOp.data.length !== 33) {
    return null;
  }
  if (!ecc.isPointCompressed(pubOp.data)) {
    return null;
  }
  const ordinaryPubkey = pubOp.data;

  // Locate the h distance-gate blocks working from the end (each gate has 14 ops).
  const gateStart = ops.length - 2 - positions * 14;
  if (gateStart < 0) {
    return null;
  }
  const dLengths: number[] = [];
  const codeSepOffsets: number[] = [];
  for (let i = 0; i < positions; i++) {
    const base = gateStart + i * 14;
    const lenOp = ops[base + 7];
    const dVal =
      lenOp.opcode === OP_0
        ? 0
        : lenOp.opcode >= OP_1 && lenOp.opcode <= 0x60
        ? lenOp.opcode - OP_1 + 1
        : lenOp.data
        ? decodeMinimalNonNegativeScriptNum(lenOp.data)
        : null;
    if (dVal === null || dVal < 40 || dVal > 73) {
      return null;
    }
    const csOp = ops[base + 11];
    if (csOp.opcode !== OP_CODESEPARATOR) {
      return null;
    }
    dLengths.push(dVal);
    codeSepOffsets.push(csOp.offset);
  }
  return { dLengths, ordinaryPubkey, codeSepOffsets };
}

function isLowS(sig64: Buffer): boolean {
  const s = BigInt('0x' + sig64.subarray(32, 64).toString('hex'));
  return s >= 1n && s <= SECP256K1_HALF_ORDER;
}

function verifyDerSig(
  sighash: Buffer,
  pubkey: Buffer,
  derWithHashType: Buffer
): { valid: boolean; strictLowS: boolean } {
  if (derWithHashType.length < 9 || derWithHashType[derWithHashType.length - 1] !== SIGHASH_ALL) {
    return { valid: false, strictLowS: false };
  }
  if (!ecc.isPointCompressed(pubkey)) {
    return { valid: false, strictLowS: false };
  }
  try {
    const decoded = btcScript.signature.decode(derWithHashType);
    if (decoded.hashType !== SIGHASH_ALL) {
      return { valid: false, strictLowS: false };
    }
    const sig64 = Buffer.from(decoded.signature);
    const valid = ecc.verify(sighash, pubkey, sig64);
    return { valid, strictLowS: isLowS(sig64) };
  } catch {
    return { valid: false, strictLowS: false };
  }
}

function factorial(n: number): number {
  let acc = 1;
  for (let i = 2; i <= n; i++) {
    acc *= i;
  }
  return acc;
}

/**
 * Counts how many permutations of the h revealed openings satisfy every pin
 * constraint given the revealed openings S and revealed pin tags T.
 */
export function countPinnedArrangements(
  poolSize: number,
  positions: number,
  pins: number,
  revealedOpenings: readonly number[],
  revealedTags: readonly number[]
): number {
  const availableTagSources = new Set<number>([...revealedOpenings, ...revealedTags]);
  const initialPool: number[] = [];
  for (let i = 0; i < poolSize; i++) {
    initialPool.push(i);
  }

  let validPinnedAssignments = 0;

  function dfs(step: number, remainingOpenings: Set<number>, pool: number[]): void {
    if (step === pins) {
      validPinnedAssignments += 1;
      return;
    }
    for (const candidate of remainingOpenings) {
      const idx = pool.indexOf(candidate);
      if (idx === -1) {
        continue;
      }
      const afterOpen = pool.slice(0, idx).concat(pool.slice(idx + 1));
      const tagPos = idx + step;
      if (tagPos < 0 || tagPos >= afterOpen.length) {
        continue;
      }
      const neighbor = afterOpen[tagPos];
      if (!availableTagSources.has(neighbor)) {
        continue;
      }
      // If neighbor is an opening still required for a later gate, removing it
      // now would make that later gate impossible.
      if (remainingOpenings.has(neighbor) && neighbor !== candidate) {
        continue;
      }
      const afterPin = afterOpen.slice(0, tagPos).concat(afterOpen.slice(tagPos + 1));
      const nextRemaining = new Set(remainingOpenings);
      nextRemaining.delete(candidate);
      dfs(step + 1, nextRemaining, afterPin);
    }
  }

  dfs(0, new Set(revealedOpenings), initialPool);
  return validPinnedAssignments * factorial(positions - pins);
}

function matchAttributedEstimate(
  profile: PqsbProfileSpec,
  dLengths: readonly number[],
  arrangementsLeft: number | null
): PqsbAttributedEstimate | null {
  const levelMatch = profile.levels.find(
    (entry) =>
      entry.dLengths.length === dLengths.length &&
      entry.dLengths.every((v, idx) => v === dLengths[idx])
  );
  if (!levelMatch) {
    return null;
  }
  if (
    profile.expectedArrangementsCutoff !== null &&
    (arrangementsLeft === null || arrangementsLeft > profile.expectedArrangementsCutoff)
  ) {
    return null;
  }
  return {
    classicalForgeryLevelBits: levelMatch.levelBits,
    forgerBoundPerTry: levelMatch.boundPerTry,
    source: ESPRESSO_RESEARCH_SOURCE,
    sourceUrl: ESPRESSO_SECURITY_URL,
    scopeNote:
      'Attributed classical forgery work per try under Espresso Systems research assumptions (random-oracle digests, HASH160 preimage resistance, fresh secrets, single use, pre-confirmation window); experimental and unaudited; quantum search changes the cost model.',
    arrangementsLeft,
    arrangementsCutoff: profile.expectedArrangementsCutoff,
  };
}

function emptyChecks(): PqsbVerificationChecks {
  return {
    prevoutIsP2wshV0: false,
    witnessScriptHashMatch: false,
    layoutReconstructed: false,
    commitmentsVerified: false,
    pinsVerified: null,
    tLengthsVerified: false,
    bip143SignaturesVerified: false,
    signatureChecksPassed: 0,
    signatureChecksExpected: 0,
    relayStandard: false,
    arrangementsChecked: null,
  };
}

function makeNegativeResult(
  outcome: Exclude<PqsbInputVerificationResult['outcome'], 'recognized_spend'>,
  checks: PqsbVerificationChecks,
  rejectionReason: string | null,
  extras: Partial<PqsbInputVerificationResult> = {}
): PqsbInputVerificationResult {
  return {
    outcome,
    rulesRevision: PQSB_RULES_REVISION,
    layout: null,
    layoutTitle: null,
    layoutDetail: null,
    witnessScriptSha256: null,
    witnessScriptBytes: null,
    witnessItems: null,
    scriptOpCount: null,
    commitmentsCount: null,
    positionsCount: null,
    pinsCount: null,
    dLengths: null,
    checks,
    attributedEstimate: null,
    rejectionReason,
    ...extras,
  };
}

export function verifyPqsbSegwitInput(req: PqsbInputVerificationRequest): PqsbInputVerificationResult {
  const checks = emptyChecks();

  if (req.network !== 'mainnet' && req.network !== 'regtest') {
    return makeNegativeResult('not_pqsb', checks, 'unsupported-network');
  }

  const prevoutHex = (req.prevoutScriptPubKeyHex || '').toLowerCase();
  const isP2wshV0 = prevoutHex.length === 68 && prevoutHex.startsWith('0020') && /^[0-9a-f]{68}$/.test(prevoutHex);

  if (!isP2wshV0) {
    if (prevoutHex && isLegacyPqsbLikePrevout(prevoutHex)) {
      return makeNegativeResult('unsupported_legacy', checks, 'legacy-pqsb-excluded-from-segwit');
    }
    return makeNegativeResult('not_pqsb', checks, null);
  }
  checks.prevoutIsP2wshV0 = true;

  if (!Array.isArray(req.witnessHex) || req.witnessHex.length < 2) {
    return makeNegativeResult('not_pqsb', checks, null);
  }

  const witness: Buffer[] = [];
  for (const itemHex of req.witnessHex) {
    if (typeof itemHex !== 'string' || itemHex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(itemHex)) {
      return makeNegativeResult('missing_evidence', checks, 'malformed-witness-hex');
    }
    witness.push(Buffer.from(itemHex, 'hex'));
  }

  const witnessScript = witness[witness.length - 1];
  // Cheap pre-filter: all PQSB SegWit scripts have >= 20 commitments (> 420 bytes)
  if (witnessScript.length < 420) {
    return makeNegativeResult('not_pqsb', checks, null);
  }

  const parsedScript = parseScriptStrict(witnessScript);
  if (!parsedScript) {
    return makeNegativeResult('not_pqsb', checks, null);
  }

  const pqsbLike = isPqsbLikeWitnessScript(parsedScript.ops);
  if (!pqsbLike) {
    return makeNegativeResult('not_pqsb', checks, null);
  }

  const witnessScriptSha256 = sha256(witnessScript).toString('hex');
  const expectedProgram = prevoutHex.slice(4);
  checks.witnessScriptHashMatch = witnessScriptSha256 === expectedProgram;

  if (!checks.witnessScriptHashMatch) {
    return makeNegativeResult('missing_evidence', checks, 'witness-script-hash-mismatch', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
    });
  }

  // Count leading 20-byte commitment pushes
  let leadingCommitments = 0;
  while (
    leadingCommitments < parsedScript.ops.length &&
    parsedScript.ops[leadingCommitments].opcode === 0x14 &&
    parsedScript.ops[leadingCommitments].data?.length === 20
  ) {
    leadingCommitments += 1;
  }

  const commitments: Buffer[] = [];
  for (let i = 0; i < leadingCommitments; i++) {
    commitments.push(parsedScript.ops[i].data!);
  }

  // Try matching against the versioned profile matrix via exact byte-for-byte reconstruction
  let matchedProfile: PqsbProfileSpec | null = null;
  let extracted: { dLengths: number[]; ordinaryPubkey: Buffer; codeSepOffsets: number[] } | null = null;

  for (const profile of PQSB_SEGWIT_PROFILES) {
    if (profile.commitments !== leadingCommitments) {
      continue;
    }
    const candidateExtract = extractDLengthsAndPubkey(parsedScript.ops, profile.positions);
    if (!candidateExtract) {
      continue;
    }
    const rebuilt = buildProfileWitnessScript(
      profile,
      commitments,
      candidateExtract.dLengths,
      candidateExtract.ordinaryPubkey
    );
    if (Buffer.compare(rebuilt, witnessScript) === 0) {
      matchedProfile = profile;
      extracted = candidateExtract;
      break;
    }
  }

  if (!matchedProfile || !extracted) {
    return makeNegativeResult('unknown_layout', checks, 'unrecognized-pqsb-segwit-layout', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
      commitmentsCount: leadingCommitments,
    });
  }

  if (parsedScript.nonPushOpCount > 201) {
    return makeNegativeResult('unknown_layout', checks, 'script-op-limit-exceeded', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
    });
  }
  checks.layoutReconstructed = true;

  const { commitments: N, positions: h, pins: P, clampLastIndex } = matchedProfile;
  const { dLengths, ordinaryPubkey, codeSepOffsets } = extracted;
  checks.signatureChecksExpected = 4 * h + 1;

  // Validate required tx / prevout evidence
  if (
    typeof req.prevoutValueSats !== 'number' ||
    !Number.isSafeInteger(req.prevoutValueSats) ||
    req.prevoutValueSats < 0 ||
    (!req.parsedTx && !req.rawTxHex)
  ) {
    return makeNegativeResult('missing_evidence', checks, 'missing-raw-tx-or-prevout-amount', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
      commitmentsCount: N,
      positionsCount: h,
      pinsCount: P,
      dLengths,
    });
  }

  let tx: Transaction;
  try {
    tx = req.parsedTx || Transaction.fromHex(req.rawTxHex!);
  } catch {
    return makeNegativeResult('missing_evidence', checks, 'invalid-raw-tx-hex', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
    });
  }

  if (req.vinIndex < 0 || req.vinIndex >= tx.ins.length) {
    return makeNegativeResult('missing_evidence', checks, 'invalid-vin-index', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
    });
  }

  const expectedWitnessCount = 1 + 5 * h + P + 1;
  if (witness.length !== expectedWitnessCount) {
    return makeNegativeResult('missing_evidence', checks, 'unexpected-witness-item-count', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
      commitmentsCount: N,
      positionsCount: h,
      pinsCount: P,
      dLengths,
    });
  }

  // Unpack witness stack (bottom-first: ordinarySig, then positions h-1 down to 0, then witnessScript)
  const ordinarySig = witness[0];
  interface PositionWitness {
    T: Buffer;
    A: Buffer;
    Sigma: Buffer;
    B: Buffer;
    tag: Buffer | null;
    idxBuf: Buffer;
    idx: number;
  }
  const posWitnesses: PositionWitness[] = new Array(h);
  let cursor = 1;
  for (let i = h - 1; i >= 0; i--) {
    const tag = i < P ? witness[cursor++] : null;
    const T = witness[cursor++];
    const A = witness[cursor++];
    const Sigma = witness[cursor++];
    const B = witness[cursor++];
    const idxBuf = witness[cursor++];
    const idx = decodeMinimalNonNegativeScriptNum(idxBuf);
    if (idx === null) {
      return makeNegativeResult('missing_evidence', checks, `invalid-scriptnum-index-pos-${i}`, {
        witnessScriptSha256,
        witnessScriptBytes: witnessScript.length,
        witnessItems: witness.length,
        scriptOpCount: parsedScript.nonPushOpCount,
      });
    }
    posWitnesses[i] = { T, A, Sigma, B, tag, idxBuf, idx };
  }

  // Simulate commitment pool selection and pin checks (C_1 is top of pool = index 0)
  // In the script, leading pushes are C_N ... C_1, so top-of-stack pool[0] = commitments[N - 1]
  const pool: { commitment: Buffer; origIdx: number }[] = [];
  for (let depth = 0; depth < N; depth++) {
    pool.push({ commitment: commitments[N - 1 - depth], origIdx: depth });
  }

  const revealedOpeningOrigIdxs: number[] = [];
  const revealedTagOrigIdxs: number[] = [];
  let commitmentsOk = true;
  let pinsOk: boolean | null = P > 0 ? true : null;
  let tLengthsOk = true;

  for (let i = 0; i < h; i++) {
    const pw = posWitnesses[i];
    if (pw.T.length !== dLengths[i]) {
      tLengthsOk = false;
    }

    let pickDepth = pw.idx;
    if (clampLastIndex && i === h - 1) {
      pickDepth = Math.min(pickDepth, N - h);
    }

    if (pickDepth < 0 || pickDepth >= pool.length) {
      commitmentsOk = false;
      break;
    }

    const chosen = pool.splice(pickDepth, 1)[0];
    if (!hash160(pw.Sigma).equals(chosen.commitment)) {
      commitmentsOk = false;
      break;
    }
    revealedOpeningOrigIdxs.push(chosen.origIdx);

    if (i < P) {
      const pinDepth = pw.idx + i;
      if (!pw.tag || pinDepth < 0 || pinDepth >= pool.length) {
        pinsOk = false;
        break;
      }
      const pinChosen = pool.splice(pinDepth, 1)[0];
      if (!ripemd160(pw.tag).equals(pinChosen.commitment)) {
        pinsOk = false;
        break;
      }
      revealedTagOrigIdxs.push(pinChosen.origIdx);
    }
  }

  checks.commitmentsVerified = commitmentsOk;
  checks.pinsVerified = pinsOk;
  checks.tLengthsVerified = tLengthsOk;

  if (!commitmentsOk || pinsOk === false || !tLengthsOk) {
    return makeNegativeResult('missing_evidence', checks, 'commitment-pin-or-tlength-check-failed', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
      commitmentsCount: N,
      positionsCount: h,
      pinsCount: P,
      dLengths,
    });
  }

  // Compute BIP143 witness-v0 sighashes for all h + 1 OP_CODESEPARATOR segments
  const sighashes: Buffer[] = [];
  sighashes.push(tx.hashForWitnessV0(req.vinIndex, witnessScript, req.prevoutValueSats, SIGHASH_ALL));
  for (let k = 0; k < h; k++) {
    const subscript = witnessScript.subarray(codeSepOffsets[k] + 1);
    sighashes.push(tx.hashForWitnessV0(req.vinIndex, subscript, req.prevoutValueSats, SIGHASH_ALL));
  }

  // Verify all 4*h distance-gate ECDSA checks + final ordinary ECDSA check
  let sigsPassed = 0;
  let allLowS = true;
  for (let i = 0; i < h; i++) {
    const pw = posWitnesses[i];
    const zHi = sighashes[i];
    const zLo = sighashes[i + 1];

    const c1 = verifyDerSig(zHi, pw.A, pw.Sigma);
    const c2 = verifyDerSig(zHi, pw.B, pw.T);
    const c3 = verifyDerSig(zLo, pw.B, pw.Sigma);
    const c4 = verifyDerSig(zLo, pw.A, pw.T);

    for (const c of [c1, c2, c3, c4]) {
      if (c.valid) sigsPassed += 1;
      if (!c.strictLowS) allLowS = false;
    }
  }
  const finalCheck = verifyDerSig(sighashes[h], ordinaryPubkey, ordinarySig);
  if (finalCheck.valid) sigsPassed += 1;
  if (!finalCheck.strictLowS) allLowS = false;

  checks.signatureChecksPassed = sigsPassed;
  checks.bip143SignaturesVerified = sigsPassed === checks.signatureChecksExpected;

  const relayStandard =
    witnessScript.length <= 3600 &&
    witness.length <= 100 &&
    witness.slice(0, -1).every((item) => item.length <= 80) &&
    allLowS;
  checks.relayStandard = relayStandard;

  if (!checks.bip143SignaturesVerified) {
    return makeNegativeResult('missing_evidence', checks, 'bip143-ecdsa-verification-failed', {
      witnessScriptSha256,
      witnessScriptBytes: witnessScript.length,
      witnessItems: witness.length,
      scriptOpCount: parsedScript.nonPushOpCount,
      commitmentsCount: N,
      positionsCount: h,
      pinsCount: P,
      dLengths,
    });
  }

  let arrangementsLeft: number | null = null;
  if (P > 0) {
    arrangementsLeft = countPinnedArrangements(
      N,
      h,
      P,
      revealedOpeningOrigIdxs,
      revealedTagOrigIdxs
    );
    checks.arrangementsChecked =
      matchedProfile.expectedArrangementsCutoff !== null
        ? arrangementsLeft <= matchedProfile.expectedArrangementsCutoff
        : true;
  }

  const attributedEstimate = matchAttributedEstimate(matchedProfile, dLengths, arrangementsLeft);

  return {
    outcome: 'recognized_spend',
    rulesRevision: PQSB_RULES_REVISION,
    layout: matchedProfile.id,
    layoutTitle: matchedProfile.title,
    layoutDetail: matchedProfile.detail,
    witnessScriptSha256,
    witnessScriptBytes: witnessScript.length,
    witnessItems: witness.length,
    scriptOpCount: parsedScript.nonPushOpCount,
    commitmentsCount: N,
    positionsCount: h,
    pinsCount: P,
    dLengths,
    checks,
    attributedEstimate,
    rejectionReason: null,
  };
}
