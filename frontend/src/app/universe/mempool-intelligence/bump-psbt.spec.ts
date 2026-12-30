import { describe, expect, it } from 'vitest';
import { p2pkh, p2sh, p2tr, p2wpkh, Transaction as BtcTransaction } from '@scure/btc-signer';
import { pubECDSA, pubSchnorr } from '@scure/btc-signer/utils.js';
import { base64, hex } from '@scure/base';
import { Transaction } from '@interfaces/electrs.interface';
import { BumpPlan } from './mempool-intelligence.types';
import { BumpSafety } from './bump-safety';
import { BumpPsbtError, buildChild, buildReplacement, outputsThatCanPay } from './bump-psbt';

// Keys of this test only. They hold nothing.
const KEY = new Uint8Array(32).fill(7);
const PAYEE = '0014' + '99'.repeat(20);
const OPTIONS = { allowUnknownInputs: true, allowUnknownOutputs: true, disableScriptCheck: true };
const SCRIPTS = {
  v0_p2wpkh: hex.encode(p2wpkh(pubECDSA(KEY)).script),
  v1_p2tr: hex.encode(p2tr(pubSchnorr(KEY)).script),
  p2pkh: hex.encode(p2pkh(pubECDSA(KEY)).script),
  p2sh: hex.encode(p2sh(p2wpkh(pubECDSA(KEY))).script),
};
type Kind = keyof typeof SCRIPTS;
const PLAIN: BumpSafety = { tier: 'plain', assets: [], boundToSats: false, gaps: [], checkedProtocolIds: ['ordinals'] };

/** A coin worth 100,000 sats and the raw transaction that made it. */
function funding(kind: Kind): { txid: string; raw: string } {
  const parent = new BtcTransaction({ ...OPTIONS, version: 2 });
  parent.addOutput({ script: hex.decode(SCRIPTS[kind]), amount: 100_000n });
  parent.addInput({ txid: '01'.repeat(32), index: 0, finalScriptSig: new Uint8Array([0x51]) });
  return { txid: parent.id, raw: hex.encode(parent.toBytes(true, false)) };
}

/** Pays 60,000 to somebody, 39,000 back, and 1,000 as the fee. */
function payment(kind: Kind, change: Partial<Transaction> = {}): { tx: Transaction; previous: Map<string, string> } {
  const coin = funding(kind);
  const type = (script: string) => (Object.keys(SCRIPTS) as Kind[]).find(name => SCRIPTS[name] === script) ?? 'v0_p2wpkh';
  const out = (scriptpubkey: string, value: number) => ({ scriptpubkey, scriptpubkey_type: type(scriptpubkey), value });
  const tx = {
    txid: 'e'.repeat(64), version: 2, locktime: 0, fee: 1_000, status: { confirmed: false },
    vin: [{ txid: coin.txid, vout: 0, sequence: 0xffffffff, witness: [], scriptsig: kind === 'p2sh' ? '16' + hex.encode(p2wpkh(pubECDSA(KEY)).script) : '', prevout: out(SCRIPTS[kind], 100_000) }],
    vout: [out(PAYEE, 60_000), out(SCRIPTS[kind], 39_000)],
    ...change,
  } as unknown as Transaction;
  return { tx, previous: new Map([[coin.txid, coin.raw]]) };
}

function plan(tx: Transaction, change: { rbf?: object; cpfp?: object } = {}): BumpPlan {
  return {
    txid: tx.txid, currentFeeSats: tx.fee, currentFeerate: 7, targetFeerate: 20, alreadyAtTarget: false, outputsToCheckForAssets: [0, 1],
    rbf: { available: true, requiredFeeSats: 3_000, additionalFeeSats: 2_000, evictedTxids: [], ...change.rbf },
    cpfp: { available: true, spendOutputIndex: 1, spendValueSats: 39_000, childVsize: 110, requiredChildFeeSats: 4_000, changeSats: 35_000, ...change.cpfp },
  } as unknown as BumpPlan;
}

const read = (value: string) => BtcTransaction.fromPSBT(base64.decode(value), OPTIONS);
const problem = (run: () => unknown): string => { try { run(); } catch (e) { return (e as BumpPsbtError).problem; } return 'none'; };

describe('buildReplacement', () => {
  it.each(['v0_p2wpkh', 'v1_p2tr', 'p2sh', 'p2pkh'] as const)('gives a %s wallet a file it can sign and send', kind => {
    const { tx, previous } = payment(kind);
    const built = buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: false, payFrom: 1, previous });
    expect(built).toMatchObject({ route: 'replace', feeSats: 3_000, remainingSats: 37_000, fileName: 'replace-eeeeeeee.psbt' });
    const psbt = read(built.base64);
    expect(psbt.getInput(0).sequence).toBe(0xfffffffd);
    expect([0, 1].map(i => psbt.getOutput(i).amount)).toEqual([60_000n, 37_000n]);
    expect(hex.encode(psbt.getOutput(0).script!)).toBe(PAYEE);
    if (kind === 'v1_p2tr') { psbt.updateInput(0, { tapInternalKey: pubSchnorr(KEY) }); }
    psbt.sign(KEY);
    psbt.finalize();
    expect(psbt.fee).toBe(3_000n);
    expect(psbt.extract().length).toBeGreaterThan(100);
  });

  it('carries no key, signature or finished script', () => {
    const { tx, previous } = payment('v0_p2wpkh');
    const input = read(buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: false, payFrom: 1, previous }).base64).getInput(0);
    expect(input.partialSig ?? input.tapKeySig ?? input.finalScriptWitness ?? input.finalScriptSig?.length ?? 0).toBeFalsy();
  });

  it('never picks the output itself', () => {
    const { tx } = payment('v0_p2wpkh');
    expect(problem(() => buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: true, payFrom: null }))).toBe('choose-output');
    expect(outputsThatCanPay(tx, plan(tx))).toEqual([0, 1]);
    expect(outputsThatCanPay(tx, plan(tx, { rbf: { additionalFeeSats: 38_900 } }))).toEqual([0]);
  });

  it('waits for a yes when an asset was found or something stayed open', () => {
    const { tx } = payment('v0_p2wpkh');
    for (const tier of ['holds-asset', 'not-fully-checked'] as const) {
      const request = { tx, plan: plan(tx), safety: { ...PLAIN, tier }, payFrom: 1 };
      expect(problem(() => buildReplacement({ ...request, acknowledged: false }))).toBe('needs-acknowledgement');
      expect(problem(() => buildReplacement({ ...request, acknowledged: true }))).toBe('none');
    }
  });

  it('keeps data outputs, order, version, lock time and an older signal', () => {
    const { tx } = payment('v0_p2wpkh', { version: 3, locktime: 981_000 });
    tx.vin[0].sequence = 5;
    tx.vout.unshift({ scriptpubkey: '6a5d0101', scriptpubkey_type: 'op_return', value: 0 } as never);
    const psbt = read(buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: true, payFrom: 2 }).base64);
    expect([psbt.version, psbt.lockTime, psbt.getInput(0).sequence]).toEqual([3, 981_000, 5]);
    expect(hex.encode(psbt.getOutput(0).script!)).toBe('6a5d0101');
    expect(psbt.getOutput(2).amount).toBe(37_000n);
    expect(problem(() => buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: true, payFrom: 0 }))).toBe('output-cannot-pay');
  });

  it('refuses a plan that no longer fits the transaction', () => {
    const { tx } = payment('v0_p2wpkh');
    const go = (p: BumpPlan, t = tx) => problem(() => buildReplacement({ tx: t, plan: p, safety: PLAIN, acknowledged: true, payFrom: 1 }));
    expect(go({ ...plan(tx), txid: 'd'.repeat(64) })).toBe('plan-outdated');
    expect(go({ ...plan(tx), currentFeeSats: 999 })).toBe('plan-outdated');
    expect(go(plan(tx, { rbf: { requiredFeeSats: 2_500 } }))).toBe('plan-outdated');
    expect(go(plan(tx), { ...tx, status: { confirmed: true } } as Transaction)).toBe('plan-outdated');
    expect(go(plan(tx), { ...tx, vin: [{ ...tx.vin[0], prevout: null }] } as never)).toBe('plan-outdated');
    expect(go(plan(tx, { rbf: { available: false } }))).toBe('route-closed');
    expect(go(plan(tx, { rbf: { requiredFeeSats: 39_800, additionalFeeSats: 38_800 } }))).toBe('output-too-small');
  });

  it('asks for the earlier transaction of an old style input, and checks it', () => {
    const { tx } = payment('p2pkh');
    const request = { tx, plan: plan(tx), safety: PLAIN, acknowledged: false, payFrom: 1 };
    try { buildReplacement(request); expect.unreachable(); } catch (e) {
      expect(e).toMatchObject({ problem: 'needs-previous-transactions', txids: [tx.vin[0].txid] });
    }
    const wrong = new Map([[tx.vin[0].txid, funding('v1_p2tr').raw]]);
    expect(problem(() => buildReplacement({ ...request, previous: wrong }))).toBe('not-readable');
    expect(problem(() => buildReplacement({ ...request, previous: new Map([[tx.vin[0].txid, 'zz']]) }))).toBe('not-readable');
  });

  it('leaves a script spend to the wallet that made it', () => {
    const { tx } = payment('v1_p2tr');
    tx.vin[0].witness = ['11'.repeat(64), '51', 'c0' + '44'.repeat(32)];
    expect(problem(() => buildReplacement({ tx, plan: plan(tx), safety: PLAIN, acknowledged: true, payFrom: 1 }))).toBe('script-input');
  });
});

describe('buildChild', () => {
  it('spends the output back to where it was and pays for both', () => {
    const { tx } = payment('v0_p2wpkh');
    const built = buildChild({ tx, plan: plan(tx), safety: PLAIN, acknowledged: false });
    expect(built).toMatchObject({ route: 'child', feeSats: 4_000, remainingSats: 35_000, fileName: 'speed-up-eeeeeeee.psbt' });
    const psbt = read(built.base64);
    expect([psbt.inputsLength, psbt.outputsLength, psbt.version]).toEqual([1, 1, 2]);
    expect(hex.encode(psbt.getOutput(0).script!)).toBe(SCRIPTS.v0_p2wpkh);
    psbt.sign(KEY);
    psbt.finalize();
    expect(psbt.fee).toBe(4_000n);
  });

  it('gives a version 3 parent a version 3 child', () => {
    const { tx } = payment('v1_p2tr', { version: 3 });
    expect(read(buildChild({ tx, plan: plan(tx), safety: PLAIN, acknowledged: false }).base64).version).toBe(3);
  });

  it('refuses what cannot be relayed or no longer fits', () => {
    const { tx } = payment('v0_p2wpkh');
    const go = (cpfp: object, extra: object = {}) => problem(() => buildChild({ tx, plan: plan(tx, { cpfp }), safety: PLAIN, acknowledged: false, ...extra }));
    expect(go({ available: false })).toBe('route-closed');
    expect(go({ spendValueSats: 38_000 })).toBe('plan-outdated');
    expect(go({ changeSats: 36_000 })).toBe('plan-outdated');
    expect(go({ spendOutputIndex: 9 })).toBe('plan-outdated');
    expect(go({ requiredChildFeeSats: 38_800, changeSats: 200 })).toBe('output-too-small');
    expect(go({}, { safety: { ...PLAIN, tier: 'holds-asset' } })).toBe('needs-acknowledgement');
    const old = payment('p2pkh');
    expect(problem(() => buildChild({ tx: old.tx, plan: plan(old.tx), safety: PLAIN, acknowledged: false }))).toBe('needs-previous-transactions');
  });
});
