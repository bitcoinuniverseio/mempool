import { describe, expect, it } from 'vitest';
import { detectProtocols, runestoneTags } from '@app/universe/pulse-detect';

const hex = (text: string): string => Array.from(text, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

function inscription(body: string, contentType = 'text/plain;charset=utf-8'): string {
  const key = '20' + 'ab'.repeat(32) + 'ac';
  const type = hex(contentType);
  const content = hex(body);
  return key + '0063036f7264' + '0101' + (type.length / 2).toString(16).padStart(2, '0') + type
    + '00' + '4c' + (content.length / 2).toString(16).padStart(2, '0') + content + '68';
}

describe('detectProtocols', () => {
  it('finds nothing in a plain payment', () => {
    expect(detectProtocols({ txid: 'a', vin: [{ witness: ['3044', '02ab'] }], vout: [{ scriptpubkey: '0014' + 'cd'.repeat(20) }] }))
      .toEqual({ protocolIds: [], hint: '' });
  });

  it('tolerates a missing transaction', () => {
    expect(detectProtocols(null)).toEqual({ protocolIds: [], hint: '' });
  });

  it('reads a runestone from an OP_RETURN OP_13 output', () => {
    const result = detectProtocols({ vout: [{ scriptpubkey: '6a5d0b00c0a2330380' }, { scriptpubkey: '5120' + 'ef'.repeat(32) }] });
    expect(result).toEqual({ protocolIds: ['runes'], hint: 'Runestone' });
  });

  it('does not report a plain data output as a protocol', () => {
    expect(detectProtocols({ vout: [{ scriptpubkey: '6a0b68656c6c6f' }] })).toEqual({ protocolIds: [], hint: '' });
  });

  it('reads an inscription envelope from the witness', () => {
    const result = detectProtocols({ vin: [{ witness: ['ab'.repeat(64), inscription('hello'), 'c0' + 'aa'.repeat(32)] }] });
    expect(result).toEqual({ protocolIds: ['ordinals'], hint: 'Inscription' });
  });

  it('names a BRC-20 operation from the inscription body', () => {
    const body = '{"p":"brc-20","op":"mint","tick":"ordi","amt":"1000"}';
    expect(detectProtocols({ vin: [{ witness: ['ab', inscription(body)] }] })).toEqual({ protocolIds: ['brc20', 'ordinals'], hint: 'BRC-20 mint' });
  });

  it('names a TAP transfer and a bitmap claim', () => {
    expect(detectProtocols({ vin: [{ witness: [inscription('{"p": "tap", "op": "token-transfer"}')] }] }).protocolIds).toEqual(['ordinals', 'tap']);
    expect(detectProtocols({ vin: [{ witness: [inscription('812345.bitmap')] }] })).toEqual({ protocolIds: ['bitmap', 'ordinals'], hint: 'Bitmap' });
  });

  // Both scripts are from mainnet blocks 980900 to 980936.
  it('reads an Alkanes call from the runestone protocol field', () => {
    const call = '6a5d1f1600ff7f818ceca2d08bc0a88281d29590c0c12dff7fdd80c492c8d3f4d710';
    expect(runestoneTags(call)).toEqual([22, 16383, 16383]);
    expect(detectProtocols({ vout: [{ scriptpubkey: call }] })).toEqual({ protocolIds: ['alkanes'], hint: 'Alkanes' });
  });

  it('keeps the rune mint an Alkanes call also carries', () => {
    const mintAndCall = '6a5d1214011400ff7f818cec82d08bc0a88281d215';
    expect(runestoneTags(mintAndCall)).toEqual([20, 20, 16383]);
    expect(detectProtocols({ vout: [{ scriptpubkey: mintAndCall }] }))
      .toEqual({ protocolIds: ['alkanes', 'runes'], hint: 'Alkanes, Runestone' });
  });

  it('reads no tags from a malformed runestone', () => {
    expect(runestoneTags('6a5d0b00c0a2330380')).toEqual([]);
    expect(runestoneTags('6a0b68656c6c6f')).toEqual([]);
  });
});
