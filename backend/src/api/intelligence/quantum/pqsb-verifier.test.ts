import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { verifyPqsbSegwitInput } from './pqsb-verifier';

interface MainnetFixture {
  height: number;
  blockHash: string;
  blockTime: number;
  txid: string;
  hex: string;
  vsize: number;
  feeSats: number;
  vin: number;
  fundingTxid: string;
  fundingVout: number;
  fundingHeight: number;
  prevoutValueSats: number;
  prevoutScriptPubKeyHex: string;
  witness: string[];
}

const fixtures: Record<string, MainnetFixture> = JSON.parse(
  fs.readFileSync(path.join(__dirname, '__fixtures__', 'pqsb-mainnet-fixtures.json'), 'utf8')
);

function verifyFixture(f: MainnetFixture, overrides: Partial<Parameters<typeof verifyPqsbSegwitInput>[0]> = {}) {
  return verifyPqsbSegwitInput({
    network: 'mainnet',
    rawTxHex: f.hex,
    vinIndex: f.vin,
    prevoutScriptPubKeyHex: f.prevoutScriptPubKeyHex,
    prevoutValueSats: f.prevoutValueSats,
    witnessHex: f.witness,
    ...overrides,
  });
}

describe('verifyPqsbSegwitInput (deterministic PQSB-SegWit verifier)', () => {
  it('recognizes and cryptographically verifies the first clamped P2WSH mainnet spend (block 978245)', () => {
    const res = verifyFixture(fixtures.first_clamped);
    expect(res.outcome).toBe('recognized_spend');
    expect(res.layout).toBe('p2wsh-first');
    expect(res.checks.prevoutIsP2wshV0).toBe(true);
    expect(res.checks.witnessScriptHashMatch).toBe(true);
    expect(res.checks.layoutReconstructed).toBe(true);
    expect(res.checks.commitmentsVerified).toBe(true);
    expect(res.checks.pinsVerified).toBeNull();
    expect(res.checks.tLengthsVerified).toBe(true);
    expect(res.checks.bip143SignaturesVerified).toBe(true);
    expect(res.checks.signatureChecksPassed).toBe(41);
    expect(res.checks.signatureChecksExpected).toBe(41);
    expect(res.checks.relayStandard).toBe(true);
    expect(res.dLengths).toEqual([58, 58, 58, 58, 59, 59, 59, 59, 59, 59]);
    expect(res.attributedEstimate?.classicalForgeryLevelBits).toBe(80);
  });

  it('recognizes and verifies the published unpinned 90-commitment spend (block 978456, level 80)', () => {
    const res = verifyFixture(fixtures.nopins_90_level80);
    expect(res.outcome).toBe('recognized_spend');
    expect(res.layout).toBe('p2wsh-nopins-90');
    expect(res.checks.bip143SignaturesVerified).toBe(true);
    expect(res.checks.signatureChecksPassed).toBe(41);
    expect(res.checks.relayStandard).toBe(true);
    expect(res.attributedEstimate?.classicalForgeryLevelBits).toBe(80);
    expect(res.attributedEstimate?.forgerBoundPerTry).toBe('2^-80.19');
  });

  it('recognizes and verifies the pinned 4-pin mainnet spend (block 978542, level 88, 120 arrangements)', () => {
    const res = verifyFixture(fixtures.pins_79_level88);
    expect(res.outcome).toBe('recognized_spend');
    expect(res.layout).toBe('p2wsh-pins');
    expect(res.checks.pinsVerified).toBe(true);
    expect(res.checks.bip143SignaturesVerified).toBe(true);
    expect(res.checks.signatureChecksPassed).toBe(37);
    expect(res.checks.arrangementsChecked).toBe(true);
    expect(res.attributedEstimate?.classicalForgeryLevelBits).toBe(88);
    expect(res.attributedEstimate?.forgerBoundPerTry).toBe('2^-88.09');
    expect(res.attributedEstimate?.arrangementsLeft).toBe(120);
  });

  it('recognizes and verifies the pinned 6-pin mainnet spend (block 979034, level 87, 2 arrangements)', () => {
    const res = verifyFixture(fixtures.pins_88_level87);
    expect(res.outcome).toBe('recognized_spend');
    expect(res.layout).toBe('p2wsh-pins-88');
    expect(res.checks.pinsVerified).toBe(true);
    expect(res.checks.bip143SignaturesVerified).toBe(true);
    expect(res.checks.signatureChecksPassed).toBe(33);
    expect(res.checks.arrangementsChecked).toBe(true);
    expect(res.attributedEstimate?.classicalForgeryLevelBits).toBe(87);
    expect(res.attributedEstimate?.forgerBoundPerTry).toBe('2^-87.00');
    expect(res.attributedEstimate?.arrangementsLeft).toBe(2);
  });

  it('keeps the unknown SegWit demonstration (block 978653, d3bbe667...) outside recognized counts with no level', () => {
    const res = verifyFixture(fixtures.unknown_segwit);
    expect(res.outcome).toBe('unknown_layout');
    expect(res.layout).toBeNull();
    expect(res.attributedEstimate).toBeNull();
    expect(res.checks.witnessScriptHashMatch).toBe(true);
    expect(res.checks.layoutReconstructed).toBe(false);
  });

  it('excludes the Legacy PQSB mainnet spend (block 978560, ec6e7734...) as unsupported_legacy', () => {
    const res = verifyFixture(fixtures.legacy_negative);
    expect(res.outcome).toBe('unsupported_legacy');
    expect(res.layout).toBeNull();
    expect(res.attributedEstimate).toBeNull();
  });

  it('rejects ordinary 2-of-3 P2WSH multisig and lookalike scripts as not_pqsb', () => {
    // 2-of-3 multisig witnessScript: OP_2 <33B> <33B> <33B> OP_3 OP_CHECKMULTISIG
    const pub = Buffer.alloc(33, 0x02);
    const msScript = Buffer.concat([
      Buffer.from([0x52]),
      Buffer.from([33]), pub,
      Buffer.from([33]), pub,
      Buffer.from([33]), pub,
      Buffer.from([0x53, 0xae]),
    ]);
    const spk = '0020' + createHash('sha256').update(msScript).digest('hex');
    const res = verifyPqsbSegwitInput({
      network: 'mainnet',
      rawTxHex: fixtures.pins_79_level88.hex,
      vinIndex: 0,
      prevoutScriptPubKeyHex: spk,
      prevoutValueSats: 10000,
      witnessHex: ['', '3044', '3044', msScript.toString('hex')],
    });
    expect(res.outcome).toBe('not_pqsb');
  });

  it('fails cryptographic verification when prevout amount is off by 1 satoshi', () => {
    const f = fixtures.pins_79_level88;
    const res = verifyFixture(f, { prevoutValueSats: f.prevoutValueSats - 1 });
    expect(res.outcome).toBe('missing_evidence');
    expect(res.checks.bip143SignaturesVerified).toBe(false);
    expect(res.checks.signatureChecksPassed).toBe(0);
    expect(res.rejectionReason).toBe('bip143-ecdsa-verification-failed');
  });

  it('fails commitment verification when prevout scriptPubKey hash does not match witnessScript SHA-256', () => {
    const f = fixtures.pins_79_level88;
    const res = verifyFixture(f, { prevoutScriptPubKeyHex: '0020' + '00'.repeat(32) });
    expect(res.outcome).toBe('missing_evidence');
    expect(res.checks.witnessScriptHashMatch).toBe(false);
    expect(res.rejectionReason).toBe('witness-script-hash-mismatch');
  });

  it('rejects tampered pin tag in witness', () => {
    const f = fixtures.pins_79_level88;
    const tamperedWitness = [...f.witness];
    // Position 0 is at the top of the witness before witnessScript: (T, A, Sigma, B, tag, idx, ws)
    const pos0TagIdx = tamperedWitness.length - 3;
    const tagBuf = Buffer.from(tamperedWitness[pos0TagIdx], 'hex');
    tagBuf[0] ^= 0xff;
    tamperedWitness[pos0TagIdx] = tagBuf.toString('hex');
    const res = verifyFixture(f, { witnessHex: tamperedWitness });
    expect(res.outcome).toBe('missing_evidence');
    expect(res.checks.pinsVerified).toBe(false);
  });

  it('rejects tampered T length in witness', () => {
    const f = fixtures.nopins_90_level80;
    const tamperedWitness = [...f.witness];
    // Position 0 T is at index length - 6
    const pos0TIdx = tamperedWitness.length - 6;
    tamperedWitness[pos0TIdx] = tamperedWitness[pos0TIdx] + '00';
    const res = verifyFixture(f, { witnessHex: tamperedWitness });
    expect(res.outcome).toBe('missing_evidence');
    expect(res.checks.tLengthsVerified).toBe(false);
  });

  it('rejects missing raw transaction hex or malformed witness hex', () => {
    const f = fixtures.pins_79_level88;
    expect(verifyFixture(f, { rawTxHex: null }).outcome).toBe('missing_evidence');
    expect(verifyFixture(f, { witnessHex: ['zzzz', f.witness[f.witness.length - 1]] }).outcome).toBe('missing_evidence');
  });

  it('rejects non-mainnet/non-regtest network scopes', () => {
    const res = verifyFixture(fixtures.pins_79_level88, { network: 'signet' });
    expect(res.outcome).toBe('not_pqsb');
    expect(res.rejectionReason).toBe('unsupported-network');
  });

  it('evaluates inputs independently by vinIndex (wrong vinIndex fails verification)', () => {
    const res = verifyFixture(fixtures.pins_79_level88, { vinIndex: 1 });
    expect(res.outcome).toBe('missing_evidence');
    expect(res.rejectionReason).toBe('invalid-vin-index');
  });
});
