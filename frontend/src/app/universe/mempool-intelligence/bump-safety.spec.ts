import { describe, expect, it } from 'vitest';
import { Transaction } from '@interfaces/electrs.interface';
import { OutpointEnrichment } from '@app/universe/universe.types';
import { firstValueFrom, of, throwError } from 'rxjs';
import { BUMP_SAFETY_INPUT_LIMIT, judgeBumpSafety, readBumpSafety$, spendsThroughScript, spentOutpoints } from './bump-safety';

const PARENT = 'a'.repeat(64);
const KEY_SPEND = ['11'.repeat(64)];

function tx(options: { vin?: object[]; vout?: object[] } = {}): Transaction {
  return {
    txid: 'f'.repeat(64),
    vin: options.vin ?? [{ txid: PARENT, vout: 0, witness: KEY_SPEND, prevout: { scriptpubkey_type: 'v1_p2tr' } }],
    vout: options.vout ?? [{ scriptpubkey: '5120' + '22'.repeat(32) }],
  } as unknown as Transaction;
}

function answer(vout = 0, states: Record<string, string> = { ordinals: 'answered', runes: 'answered' }, positions: object[] = []): OutpointEnrichment {
  const protocols = Object.entries(states).map(([protocolId, state]) => ({ protocolId, state }));
  return {
    outpoint: `${PARENT}:${vout}`, status: 'ok', positions, coveredProtocolIds: Object.keys(states), unknownAttachments: false, checkpoint: null,
    freshness: { met: protocols.length > 0 && protocols.every(entry => entry.state === 'answered'), protocols },
  } as unknown as OutpointEnrichment;
}

const inscription = { state: 'active', asset: { protocolId: 'ordinals', assetId: PARENT + 'i0' } };
const rune = { state: 'active', quantityAtomic: '500', asset: { protocolId: 'runes', assetId: '840000:3', ticker: 'DOG', decimals: 5 } };

describe('judgeBumpSafety', () => {
  it('is plain only when every coin has a complete answer without assets', () => {
    expect(judgeBumpSafety(tx(), [answer()])).toEqual({ tier: 'plain', assets: [], boundToSats: false, gaps: [], checkedProtocolIds: ['ordinals', 'runes'] });
  });

  it('names what a coin holds, and whether it sits on particular satoshis', () => {
    const runes = judgeBumpSafety(tx(), [answer(0, undefined, [rune])]);
    expect(runes).toMatchObject({ tier: 'holds-asset', boundToSats: false });
    expect(runes.assets).toEqual([{ outpoint: `${PARENT}:0`, protocolId: 'runes', assetId: '840000:3', name: 'DOG', quantityAtomic: '500', decimals: 5 }]);
    expect(judgeBumpSafety(tx(), [answer(0, undefined, [rune, inscription])]).boundToSats).toBe(true);
  });

  it('counts an asset whose coin an index already calls spent', () => {
    for (const state of ['spent', 'pending', 'unknown']) { expect(judgeBumpSafety(tx(), [answer(0, undefined, [{ ...inscription, state }])]).tier).toBe('holds-asset'); }
    for (const state of ['burned', 'invalidated']) { expect(judgeBumpSafety(tx(), [answer(0, undefined, [{ ...inscription, state }])]).tier).toBe('plain'); }
  });

  it('keeps a found asset also when another index is late', () => {
    const late = judgeBumpSafety(tx(), [answer(0, { ordinals: 'behind', runes: 'answered' }, [rune])]);
    expect(late).toMatchObject({ tier: 'holds-asset', gaps: ['index-open'], checkedProtocolIds: ['runes'] });
  });

  it.each(['incomplete', 'not-indexed', 'behind', 'unverified', 'unavailable', 'no-reader'])('never reads %s as plain', state => {
    expect(judgeBumpSafety(tx(), [answer(0, { ordinals: state, runes: 'answered' })])).toMatchObject({ tier: 'not-fully-checked', gaps: ['index-open'], checkedProtocolIds: ['runes'] });
  });

  it('does not trust an answer without freshness, as an older server gives', () => {
    const { freshness, ...old } = answer() as OutpointEnrichment & { freshness: unknown };
    expect(freshness).toBeTruthy();
    expect(judgeBumpSafety(tx(), [old])).toMatchObject({ tier: 'not-fully-checked', gaps: ['index-open'], checkedProtocolIds: [] });
  });

  it('counts a protocol as checked only when every coin has it', () => {
    const vin = [0, 1].map(vout => ({ txid: PARENT, vout, witness: KEY_SPEND, prevout: { scriptpubkey_type: 'v1_p2tr' } }));
    expect(judgeBumpSafety(tx({ vin }), [answer(0), answer(1, { runes: 'answered' })]).checkedProtocolIds).toEqual(['runes']);
    expect(judgeBumpSafety(tx({ vin }), [answer(0)])).toMatchObject({ tier: 'not-fully-checked', gaps: ['input-unanswered'], checkedProtocolIds: [] });
  });

  it('is not plain without a single answer', () => {
    expect(judgeBumpSafety(tx(), []).tier).toBe('not-fully-checked');
    expect(judgeBumpSafety(tx({ vin: [] }), []).tier).toBe('not-fully-checked');
    expect(judgeBumpSafety(tx(), [answer(0, {})]).tier).toBe('not-fully-checked');
  });

  it('sees that the transaction may create something itself', () => {
    expect(judgeBumpSafety(tx({ vout: [{ scriptpubkey: '6a5d0101' }] }), [answer()])).toMatchObject({ tier: 'not-fully-checked', gaps: ['data-output'] });
    const reveal = ['11'.repeat(64), '20' + '33'.repeat(32) + 'ac0063036f7264', 'c0' + '44'.repeat(32)];
    const vin = [{ txid: PARENT, vout: 0, witness: reveal, prevout: { scriptpubkey_type: 'v1_p2tr' } }];
    expect(judgeBumpSafety(tx({ vin }), [answer()])).toMatchObject({ tier: 'not-fully-checked', gaps: ['script-reveal'] });
    const annexed = [{ ...vin[0], witness: [...reveal, '50aa'] }];
    expect(judgeBumpSafety(tx({ vin: annexed }), [answer()]).gaps).toEqual(['script-reveal']);
  });

  it('reads the reveal on whole bytes only', () => {
    const witness = ['11'.repeat(64), '1000630f', 'c0' + '44'.repeat(32)];
    const shifted = ['11'.repeat(64), '10006a30', 'c0' + '44'.repeat(32)];
    const gaps = (w: string[]) => judgeBumpSafety(tx({ vin: [{ txid: PARENT, vout: 0, witness: w, prevout: { scriptpubkey_type: 'v1_p2tr' } }] }), [answer()]).gaps;
    expect(gaps(witness)).toEqual(['script-reveal']);
    expect(gaps(shifted)).toEqual([]);
  });
});

describe('inputs', () => {
  it('leaves a coinbase out', () => {
    expect(spentOutpoints(tx({ vin: [{ is_coinbase: true, txid: '0'.repeat(64), vout: 0xffffffff }, { txid: PARENT, vout: 3 }] }))).toEqual([`${PARENT}:3`]);
  });

  it('tells a key spend from a script spend', () => {
    const vin = (type: string, witness: string[]) => ({ prevout: { scriptpubkey_type: type }, witness }) as never;
    expect(spendsThroughScript(vin('v1_p2tr', KEY_SPEND))).toBe(false);
    expect(spendsThroughScript(vin('v1_p2tr', [...KEY_SPEND, '50aa']))).toBe(false);
    expect(spendsThroughScript(vin('v0_p2wpkh', ['30', '02']))).toBe(false);
    expect(spendsThroughScript(vin('p2sh', ['30', '02']))).toBe(false);
    expect(spendsThroughScript(vin('v0_p2wsh', ['', '30', '5121']))).toBe(true);
    expect(spendsThroughScript(vin('p2sh', ['', '30', '5121']))).toBe(true);
  });
});

describe('readBumpSafety$', () => {
  const vin = (count: number) => Array.from({ length: count }, (_, vout) => ({ txid: PARENT, vout, witness: KEY_SPEND, prevout: { scriptpubkey_type: 'v1_p2tr' } }));
  const asked = (fail?: number) => {
    const calls: { outpoints: string[]; freshness?: object }[] = [];
    const getOutpoints$ = (outpoints: string[], freshness?: object) => {
      calls.push({ outpoints, freshness });
      return calls.length === fail ? throwError(() => new Error('504')) : of({ results: outpoints.map(o => answer(Number(o.split(':')[1]))) });
    };
    return { calls, api: { getOutpoints$ } };
  };

  it('asks in batches of fifty and names the allowed delay', async () => {
    const { calls, api } = asked();
    expect((await firstValueFrom(readBumpSafety$(api, tx({ vin: vin(120) })))).tier).toBe('plain');
    expect(calls.map(call => call.outpoints.length)).toEqual([50, 50, 20]);
    expect(calls[0].freshness).toEqual({ maxLagBlocks: 2 });
  });

  it('turns a lost batch into an open answer', async () => {
    expect(await firstValueFrom(readBumpSafety$(asked(2).api, tx({ vin: vin(120) })))).toMatchObject({ tier: 'not-fully-checked', gaps: ['input-unanswered'] });
  });

  it('stops asking at the limit and says that something is open', async () => {
    const { calls, api } = asked();
    expect(await firstValueFrom(readBumpSafety$(api, tx({ vin: vin(BUMP_SAFETY_INPUT_LIMIT + 1) })))).toMatchObject({ tier: 'not-fully-checked', gaps: ['input-unanswered'] });
    expect(calls).toHaveLength(BUMP_SAFETY_INPUT_LIMIT / 50);
  });

  it('answers also when there is nothing to ask', async () => {
    expect((await firstValueFrom(readBumpSafety$(asked().api, tx({ vin: [] })))).tier).toBe('not-fully-checked');
  });
});
