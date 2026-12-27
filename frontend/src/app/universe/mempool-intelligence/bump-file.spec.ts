import { describe, expect, it, vi } from 'vitest';
import { NEVER, of, throwError } from 'rxjs';
import { p2pkh, p2wpkh, Transaction as BtcTransaction } from '@scure/btc-signer';
import { pubECDSA } from '@scure/btc-signer/utils.js';
import { base64, hex } from '@scure/base';
import { BumpFileComponent } from './bump-file.component';

// Keys of this test only. They hold nothing.
const KEY = new Uint8Array(32).fill(7);
const OPTIONS = { allowUnknownInputs: true, allowUnknownOutputs: true, disableScriptCheck: true };
const MINE = hex.encode(p2wpkh(pubECDSA(KEY)).script), PAYEE = '0014' + '99'.repeat(20), OLD = hex.encode(p2pkh(pubECDSA(KEY)).script);
const TXID = 'e'.repeat(64), COIN = 'c'.repeat(64);

function payment(change: object = {}): any {
  const out = (scriptpubkey: string, value: number, scriptpubkey_address: string, scriptpubkey_type = 'v0_p2wpkh') => ({ scriptpubkey, scriptpubkey_type, scriptpubkey_address, value });
  return { txid: TXID, version: 2, locktime: 0, fee: 1_000, status: { confirmed: false },
    vin: [{ txid: COIN, vout: 0, sequence: 0xffffffff, witness: [], scriptsig: '', prevout: out(MINE, 100_000, 'mine') }],
    vout: [out(PAYEE, 60_000, 'payee'), out(MINE, 39_000, 'mine')], ...change };
}
const plan = (change: { rbf?: object; cpfp?: object } = {}): any => ({ txid: TXID, currentFeeSats: 1_000, currentFeerate: 7, targetFeerate: 20, alreadyAtTarget: false, outputsToCheckForAssets: [0, 1],
  rbf: { available: true, requiredFeeSats: 3_000, additionalFeeSats: 2_000, evictedTxids: [], ...change.rbf },
  cpfp: { available: true, spendOutputIndex: 1, spendValueSats: 39_000, childVsize: 110, requiredChildFeeSats: 4_000, changeSats: 35_000, ...change.cpfp } });
const answer = (positions: object[] = []) => ({ results: [{ outpoint: `${COIN}:0`, positions, freshness: { met: true, protocols: [{ protocolId: 'ordinals', state: 'answered' }] } }] });
const HELD = answer([{ state: 'confirmed', asset: { protocolId: 'ordinals', assetId: 'i0', displayName: 'Inscription 7' } }]);

function setup(options: { tx?: any; answers?: any; route?: 'replace' | 'child'; plan?: any; hex$?: any } = {}) {
  const electrs = { getTransaction$: vi.fn(() => options.tx ?? of(payment())), getTransactionHex$: vi.fn(() => options.hex$ ?? NEVER) };
  const api = { getOutpoints$: vi.fn(() => options.answers ?? of(answer())) };
  const c = new BumpFileComponent(electrs as any, api as any, { markForCheck: vi.fn() } as any);
  c.plan = options.plan ?? plan(); c.route = options.route ?? 'replace'; c.ngOnChanges();
  return { c, electrs, api };
}
const outputs = (c: BumpFileComponent) => { const tx = BtcTransaction.fromPSBT(base64.decode(c.file!.base64), OPTIONS);
  return Array.from({ length: tx.outputsLength }, (_, i) => [hex.encode(tx.getOutput(i).script!), Number(tx.getOutput(i).amount)]); };

describe('a file for a wallet without a speed-up button', () => {
  it('asks for nothing until the reader opens it', () => {
    const { electrs, api } = setup(); expect(electrs.getTransaction$).not.toHaveBeenCalled(); expect(api.getOutpoints$).not.toHaveBeenCalled();
  });

  it('never picks the address that pays, and takes the fee from the picked one only', async () => {
    const { c } = setup(); await c.open();
    expect([c.step, c.payFrom, c.canMake, c.choices]).toEqual(['ready', null, false, [0, 1]]);
    await c.make(); expect(c.file).toBeNull();
    c.pick(1); expect(c.canMake).toBe(true); await c.make();
    expect(c.step).toBe('done'); expect(outputs(c)).toEqual([[PAYEE, 60_000], [MINE, 37_000]]); expect(c.file).toMatchObject({ feeSats: 3_000, remainingSats: 37_000 });
  });

  it.each([['something it carries', of(HELD), 'holds-asset'], ['an index that does not answer', throwError(() => new Error('late')), 'not-fully-checked']])('needs a yes for %s', async (_name, answers, tier) => {
    const { c } = setup({ answers }); await c.open(); c.pick(1);
    expect(c.safety!.tier).toBe(tier); expect(c.canMake).toBe(false); await c.make(); expect(c.file).toBeNull();
    c.acknowledged = true; await c.make(); expect(c.step).toBe('done');
  });

  it('sends received coins back to the same address', async () => {
    const { c } = setup({ route: 'child' }); await c.open(); expect(c.childAddress).toBe('mine'); await c.make();
    expect(outputs(c)).toEqual([[MINE, 35_000]]); expect(c.file).toMatchObject({ route: 'child', feeSats: 4_000 });
  });

  it('fetches the payment behind an old coin by itself', async () => {
    const parent = new BtcTransaction({ ...OPTIONS, version: 2 }); parent.addOutput({ script: hex.decode(OLD), amount: 100_000n }); parent.addInput({ txid: '01'.repeat(32), index: 0, finalScriptSig: new Uint8Array([0x51]) });
    const tx = payment(); tx.vin[0].txid = parent.id; tx.vin[0].prevout = { scriptpubkey: OLD, scriptpubkey_type: 'p2pkh', value: 100_000 };
    const { c, electrs } = setup({ tx: of(tx), hex$: of(hex.encode(parent.toBytes(true, false)) + '\n') });
    await c.open(); c.acknowledged = true; c.pick(1); await c.make();
    expect(electrs.getTransactionHex$).toHaveBeenCalledExactlyOnceWith(parent.id); expect(c.step).toBe('done');
  });

  it.each<[string, any, RegExp, boolean]>([
    ['the payment cannot be read', { tx: throwError(() => new Error('down')) }, /could not read/, true],
    ['it was confirmed meanwhile', { tx: of(payment({ status: { confirmed: true } })) }, /has changed/, false],
    ['its fee is another one now', { tx: of(payment({ fee: 2_000 })) }, /has changed/, false],
    ['no address can pay', { plan: plan({ rbf: { additionalFeeSats: 90_000 } }) }, /slower speed/, false],
    ['a script guards the coins', { tx: of(payment({ vin: [{ ...payment().vin[0], witness: ['aa', '51'], prevout: { scriptpubkey: '0020' + '11'.repeat(32), scriptpubkey_type: 'v0_p2wsh', value: 100_000 } }] })) }, /special rules/, false],
  ])('says so when %s', async (_name, options, words, retry) => {
    const { c } = setup(options); await c.open(); expect(c.step).toBe('stopped'); expect(c.problem).toMatch(words); expect(c.canRetry).toBe(retry); expect(c.file).toBeNull();
  });

  it('forgets everything when the speed changes, also an answer still on its way', async () => {
    const { c } = setup({ answers: NEVER }); const opening = c.open(); c.plan = plan({ rbf: { requiredFeeSats: 5_000, additionalFeeSats: 4_000 } }); c.ngOnChanges(); await opening;
    expect([c.step, c.tx, c.payFrom, c.file]).toEqual(['closed', null, null, null]);
  });
});
