import { describe, expect, it } from 'vitest';
import { bitmapHeight, brc20Ticker, onwardLinks } from './onward-links';

const id = `${'a'.repeat(64)}i0`;
const links = (text: string | null, over: Partial<Parameters<typeof onwardLinks>[0]> = {}) =>
  onwardLinks({ id, network: 'mainnet', text, revealHeight: 850000, ...over });

describe('onward links of an inscription', () => {
  it('opens any mainnet inscription in the market by its full id', () => {
    expect(links(null).map((l) => l.url)).toEqual([`https://bitcoinuniverse.io/trade/ordinals/inscription/${id}`]);
  });

  it('never leads from a test network to a real market', () => {
    for (const network of ['testnet', 'testnet4', 'signet', 'regtest']) {
      expect(links('800000.bitmap', { network })).toEqual([]);
    }
  });

  it('gives nothing for a reference that is not a full id', () => {
    expect(links(null, { id: '12345' })).toEqual([]);
    expect(links(null, { id: `${id}/../x` })).toEqual([]);
  });

  it('opens the block a Bitmap names', () => {
    expect(links('800000.bitmap')[0]).toMatchObject({ kind: 'bitmap', subject: '800000', url: 'https://bitmapworld.run/bitmap/800000' });
    expect(bitmapHeight('0.bitmap', 850000)).toBe(0);
    expect(bitmapHeight('850000.bitmap', 850000)).toBe(850000);
  });

  it('refuses text that is not a Bitmap', () => {
    for (const text of ['0800000.bitmap', '-1.bitmap', '1.5.bitmap', '800000.bitmap\n', ' 800000.bitmap', '800000.BITMAP', '.bitmap', '3.800000.bitmap']) {
      expect(bitmapHeight(text, 850000), text).toBeNull();
    }
  });

  it('refuses a block mined after the reveal, or a reveal without a known block', () => {
    expect(bitmapHeight('850001.bitmap', 850000)).toBeNull();
    expect(bitmapHeight('1.bitmap', null)).toBeNull();
  });

  it('opens the token a BRC-20 operation names', () => {
    expect(links('{"p":"brc-20","op":"mint","tick":"ordi","amt":"1000"}')[0]).toMatchObject({
      kind: 'brc20', subject: 'ordi', url: 'https://bitcoinuniverse.io/trade/brc20/ordi',
    });
  });

  it('counts a ticker in bytes and escapes it', () => {
    expect(brc20Ticker('{"p":"brc-20","op":"deploy","tick":"🟧"}')).toBe('🟧');
    expect(brc20Ticker('{"p":"brc-20","op":"deploy","tick":"éééé"}')).toBeNull();
    expect(links('{"p":"brc-20","op":"mint","tick":"a/?#"}')[0].url).toBe('https://bitcoinuniverse.io/trade/brc20/a%2F%3F%23');
  });

  it('refuses other protocols, other operations and broken text', () => {
    for (const text of ['{"p":"src-20","op":"mint","tick":"kevi"}', '{"p":"brc-20","op":"burn","tick":"ordi"}', '{"p":"brc-20","op":"mint","tick":1234}', '{"p":"brc-20"', '{}', 'ordi', '[]', 'null']) {
      expect(brc20Ticker(text), text).toBeNull();
    }
  });
});
