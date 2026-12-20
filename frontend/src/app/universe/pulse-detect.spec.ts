import { describe, expect, it } from 'vitest';
import { detectProtocols } from '@app/universe/pulse-detect';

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

  it('reports any other data carrier as OP_RETURN', () => {
    expect(detectProtocols({ vout: [{ scriptpubkey: '6a0b68656c6c6f' }] })).toEqual({ protocolIds: ['op_return'], hint: 'Data output' });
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
});
