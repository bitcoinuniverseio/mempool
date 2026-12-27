import { describe, expect, it } from 'vitest';
import { carriedData, findingsInData, findingsInTransaction, sizeOf, whatWasAsked, wordsIn } from './written-inside';

const hex = (text: string): string => [...new TextEncoder().encode(text)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const out = (scriptpubkey: string): any => ({ vout: [{ scriptpubkey }] });

describe('what is written inside', () => {
  it('tells a transaction ID from raw data and from neither', () => {
    expect(whatWasAsked(' ' + 'AB'.repeat(32) + '\n')).toEqual({ kind: 'tx', value: 'ab'.repeat(32) });
    expect(whatWasAsked('6a5d')).toEqual({ kind: 'hex', value: '6a5d' });
    expect(whatWasAsked('')).toEqual({ kind: 'empty' });
    for (const input of ['6a5', 'hello', '0x6a']) { expect(whatWasAsked(input)).toEqual({ kind: 'unreadable' }); }
  });

  it('reads words only when the bytes really are words', () => {
    expect(wordsIn(hex('hello ₿'))).toBe('hello ₿');
    for (const value of ['ff00', '00', '20', '', 'zz']) { expect(wordsIn(value)).toBeNull(); }
  });

  it('joins the pieces of a message and refuses one that is cut short', () => {
    expect(carriedData('6a0568656c6c6f')).toBe('68656c6c6f');
    expect(carriedData('6a' + '026865' + '036c6c6f')).toBe('68656c6c6f');
    expect(carriedData('6a4c0568656c6c6f')).toBe('68656c6c6f');
    expect(carriedData('6a4d050068656c6c6f')).toBe('68656c6c6f');
    for (const script of ['6a0668656c6c6f', '6a4c', '76a914', '']) { expect(carriedData(script)).toBeNull(); }
  });

  it('shows pictures, tokens, runes and messages, each once', () => {
    const art: any = { txid: 't', rune: { kind: 'mint', mint: '840000:1', name: 'A•B', symbol: '⧉' }, inscriptions: [
      { id: 'xi0', kind: 'image', type: 'image/png', size: 793 }, { id: 'xi1', kind: 'json', type: 'text/plain', size: 60, protocol: 'brc20', op: 'mint', tick: 'ordi', amt: '1000' }] };
    const found = findingsInTransaction({ vout: [{ scriptpubkey: '6a5d0800c0a23301904e01' }, { scriptpubkey: '6a02' + hex('hi') }, { scriptpubkey: '0014' + '00'.repeat(20) }] }, art);
    expect(found.map((f) => f.title)).toEqual(['Picture', 'Mints 1000 ordi', 'Mints A•B', 'Message']);
    expect(found[0]).toMatchObject({ detail: '793 bytes', image: '/api/v1/art/content/xi0', link: ['/inscription', 'xi0'] });
    expect(found[2].link).toEqual(['/rune', '840000:1']); expect(found[3].text).toBe('hi');
  });

  it('gives no size for a picture borrowed from another transaction', () => {
    const [found] = findingsInTransaction(null, { txid: 't', rune: null, inscriptions: [{ id: 'xi0', kind: 'delegate', type: null, size: 0 }] });
    expect(found).toMatchObject({ title: 'Picture', image: '/api/v1/art/content/xi0', detail: undefined });
  });

  it('still shows the messages when the pictures could not be read, and nothing for a plain payment', () => {
    expect(findingsInTransaction(out('6a02' + hex('hi')), null).map((f) => f.text)).toEqual(['hi']);
    expect(findingsInTransaction(out('0014' + '00'.repeat(20)), { txid: 't', inscriptions: [], rune: null })).toEqual([]);
    expect(findingsInTransaction(null, null)).toEqual([]);
  });

  it('puts the decoder\'s answers in plain words', () => {
    const say = (protocol_id: string, parameters: any, status = 'decoded'): any => findingsInData([{ protocol_id, parameters, status }])[0];
    expect(say('runes', { edicts: [{ rune_id: '840000:1' }] })).toMatchObject({ title: 'Moves rune 840000:1', link: ['/rune', '840000:1'] });
    expect(say('runes', { edicts: [{}, {}] }).title).toBe('Moves 2 runes');
    expect(say('runes', { edicts: [], etching: { rune: 'ABC' } }).title).toBe('Creates ABC');
    expect(say('ordinals', { content_type: 'text/plain;charset=utf-8', body_size_bytes: 5 })).toMatchObject({ title: 'Text', detail: '5 bytes' });
    expect(say('brc20', { op: 'transfer', amt: '5', tick: 'ordi' }).title).toBe('Moves 5 ordi');
    expect(say('opentimestamps', { bitcoin_block_heights: [840001, 840000] }).detail).toBe('Names block 840,000');
    expect(say('generic_op_return', { data_hex: hex('hello') })).toMatchObject({ title: 'Message', text: 'hello' });
    expect(say('something_new', {}).title).toBe('Data');
  });

  it('says when data is broken or cut short, and links nowhere from a broken rune', () => {
    const [broken, cut] = findingsInData([{ protocol_id: 'runes', status: 'invalid', parameters: { edicts: [{ rune_id: '1:1' }] } }, { protocol_id: 'ordinals', status: 'incomplete', parameters: {} }]);
    expect(broken).toMatchObject({ problem: 'Broken', link: undefined }); expect(cut).toMatchObject({ problem: 'Cut short', title: 'File' });
    expect(findingsInData(null as any)).toEqual([]);
    expect([1, 999, 1500, 2_500_000].map(sizeOf)).toEqual(['1 byte', '999 bytes', '2 kB', '2.5 MB']);
  });
});
