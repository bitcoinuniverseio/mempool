import { describe, expect, it } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';
import { ChainReads, chainReferenceQuery, loadFromChain$, readChainReference } from './workbench-chain-load';

// The first payment between two people, block 170.
const TXID = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';
const PARENT = '0437cd7f8525ceed2324359c2d0ba26006d92d856a9c20fa0241106ee5a597c9';
const RAW = '0100000001c997a5e56e104102fa209c6a852dd90660a20b2d9c352423edce25857fcd3704000000004847304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901ffffffff0200ca9a3b00000000434104ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84cac00286bee0000000043410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac00000000';
const LOCK = '410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac';
const VIN = { txid: PARENT, vout: 0, is_coinbase: false, scriptsig: RAW.slice(84, 228), witness: [] as string[], prevout: { scriptpubkey: LOCK, scriptpubkey_type: 'p2pk', value: 5_000_000_000 } };

function chain(change: { tx?: object; raw?: string; spend?: unknown; error?: number } = {}): { api: ChainReads; asked: string[] } {
  const asked: string[] = [];
  const answer = (name: string, value: unknown) => { asked.push(name); return change.error === undefined ? of(value) : throwError(() => ({ status: change.error })); };
  const tx = (txid: string) => ({ txid, vin: [VIN], vout: [{ value: 1_000_000_000, scriptpubkey: LOCK, scriptpubkey_type: 'p2pk' }], status: { confirmed: true, block_height: 170 }, ...change.tx });
  return {
    asked,
    api: {
      getTransaction$: txid => answer(`tx ${txid.slice(0, 4)}`, tx(txid)) as never,
      getTransactionHex$: txid => answer(`hex ${txid.slice(0, 4)}`, change.raw ?? RAW) as never,
      getOutspend$: (txid, vout) => answer(`spend ${txid.slice(0, 4)}:${vout}`, change.spend) as never,
    },
  };
}
const load = (text: string, change = {}) => firstValueFrom(loadFromChain$(chain(change).api, readChainReference(text)!));

describe('readChainReference', () => {
  it('reads ids, outputs and links to our pages', () => {
    const only = { txid: TXID, input: null, output: null };
    expect(readChainReference(` ${TXID.toUpperCase()} `)).toEqual(only);
    expect(readChainReference(`${TXID}:1`)).toEqual({ ...only, output: 1 });
    expect(readChainReference(`https://explorer.bitcoinuniverse.io/tx/${TXID}`)).toEqual(only);
    expect(readChainReference(`/signet/tx/${TXID}?mode=details#vin=2`)).toEqual({ ...only, input: 2 });
    expect(readChainReference(`/tx/${TXID}#vout=0`)).toEqual({ ...only, output: 0 });
    expect(readChainReference(`/outpoint/${TXID}/3`)).toEqual({ ...only, output: 3 });
    expect(readChainReference(`/tools/workbench?tx=${TXID}&input=4`)).toEqual({ ...only, input: 4 });
  });

  it('never takes a draft for something public', () => {
    for (const draft of ['', RAW, LOCK, 'cHNidP8BAHUCAAAAASaBcTce3/KF6Tet7qSze3gADAVmy7OtZGQXE8pCFxv2AAAAAAD+////', `wpkh(${LOCK})`, 'and_v(v:pk(A),after(10))', `${TXID}:99999999999`, `${TXID}:4294967296`, `${TXID}00`, `/address/${TXID}`, `/tools/workbench?script=${LOCK}`, `/outpoint/${TXID}`]) {
      expect(readChainReference(draft), draft).toBeNull();
    }
  });
});

describe('chainReferenceQuery', () => {
  it('makes a link from public ids and nothing else', () => {
    expect(chainReferenceQuery(TXID, 2)).toEqual({ tx: TXID, input: 2 });
    for (const [txid, input] of [[RAW, 0], [TXID, -1], [TXID, 0.5], ['', 0]] as const) { expect(chainReferenceQuery(txid, input)).toBeNull(); }
  });
});

describe('loadFromChain$', () => {
  it('loads a transaction with the outputs and scripts of its inputs', async () => {
    expect(await load(TXID)).toEqual({
      state: 'loaded', txid: TXID, transactionHex: RAW, inputIndex: 0, confirmedHeight: 170, blocked: null,
      inputs: [{ index: 0, outpoint: `${PARENT}:0`, valueSats: 5_000_000_000, outputType: 'p2pk', scripts: [{ part: 'output script', hex: LOCK }] }],
    });
  });

  it('follows an output to the input that spends it', async () => {
    const { api, asked } = chain({ spend: { spent: true, txid: TXID, vin: 0 } });
    expect(await firstValueFrom(loadFromChain$(api, readChainReference(`${PARENT}:0`)!))).toMatchObject({ state: 'loaded', txid: TXID, inputIndex: 0 });
    expect(asked).toEqual(['tx 0437', 'spend 0437:0', 'tx f418', 'hex f418']);
  });

  it('says that an output is unspent only when the chain says so', async () => {
    expect(await load(`${PARENT}:0`, { spend: { spent: false } })).toMatchObject({ state: 'unspent', output: 0, valueSats: 1_000_000_000, scriptHex: LOCK });
    for (const spend of [undefined, {}, { spent: null }, { spent: true }]) { expect(await load(`${PARENT}:0`, { spend })).toEqual({ state: 'unavailable' }); }
  });

  it('refuses bytes that are not the ones the id names', async () => {
    expect(await load(TXID, { raw: RAW.replace('00ca9a3b', '01ca9a3b') })).toEqual({ state: 'unavailable' });
    expect(await load(TXID, { raw: '<html>' })).toEqual({ state: 'unavailable' });
    expect(await load(TXID, { tx: { txid: PARENT } })).toEqual({ state: 'unavailable' });
  });

  it('keeps not found, no answer and no such place apart', async () => {
    expect(await load(TXID, { error: 404 })).toEqual({ state: 'not-found' });
    for (const error of [0, 429, 500, 503]) { expect(await load(TXID, { error })).toEqual({ state: 'unavailable' }); }
    expect(await load(`/tx/${TXID}#vin=1`)).toEqual({ state: 'no-such-input', txid: TXID, count: 1 });
    expect(await load(`${TXID}:7`, { spend: { spent: false } })).toEqual({ state: 'no-such-output', txid: TXID, count: 1 });
  });

  it('says when an input cannot be run here', async () => {
    expect(await load(TXID, { tx: { vin: [{ is_coinbase: true }] } })).toMatchObject({ blocked: 'new-coins', inputs: [{ outpoint: null, scripts: [] }] });
    expect(await load(TXID, { tx: { vin: Array(33).fill(VIN) } })).toMatchObject({ blocked: 'too-many-inputs' });
  });

  it('finds the script inside each kind of input', async () => {
    const of1 = async (vin: object) => {
      const result = await load(TXID, { tx: { vin: [{ ...VIN, ...vin }] } });
      return result.state === 'loaded' ? result.inputs[0].scripts.slice(1).map(script => [script.part, script.hex]) : result;
    };
    const lock = (scriptpubkey_type: string) => ({ scriptpubkey: 'aa', scriptpubkey_type, value: 1 });
    const program = '0020' + '11'.repeat(32);
    expect(await of1({ prevout: lock('v0_p2wsh'), witness: ['', '30', '5121ae'] })).toEqual([['witness script', '5121ae']]);
    expect(await of1({ prevout: lock('p2sh'), scriptsig: '22' + program, witness: ['', '5121ae'] })).toEqual([['redeem script', program], ['witness script', '5121ae']]);
    expect(await of1({ prevout: lock('p2sh'), scriptsig: '00' + '02aabb' + '4c035121ae' })).toEqual([['redeem script', '5121ae']]);
    expect(await of1({ prevout: lock('p2sh'), scriptsig: '4d0300' + '5121ae' })).toEqual([['redeem script', '5121ae']]);
    expect(await of1({ prevout: lock('v1_p2tr'), witness: ['30', '20aaac', 'c0bb'] })).toEqual([['tapscript', '20aaac']]);
    expect(await of1({ prevout: lock('v1_p2tr'), witness: ['30', '20aaac', 'c0bb', '50ff'] })).toEqual([['tapscript', '20aaac']]);
    expect(await of1({ prevout: lock('v1_p2tr'), witness: ['30'] })).toEqual([]);
    expect(await of1({ prevout: lock('v0_p2wpkh'), witness: ['30', '02'] })).toEqual([]);
  });
});
