import { describe, expect, it } from 'vitest';
import { assetDestination, NamedAsset } from './asset-destination';

const ID = 'd'.repeat(64) + 'i0';
const token = (protocolId: string, ticker: string | null, assetId = ticker ?? ''): NamedAsset =>
  ({ protocolId, assetId, ticker, assetKind: 'fungible' });
const open = (asset: NamedAsset | null, chain = 'bitcoin', network = 'mainnet'): string | null => {
  const to = assetDestination(asset, chain, network);
  return to === null ? null : to.kind === 'page' ? to.route.join('/') : to.url;
};

describe('where a named asset opens', () => {
  it('prefers its page in Explorer', () => {
    expect(open({ protocolId: 'runes', assetId: '840000:3', ticker: 'DOG', assetKind: 'fungible' })).toBe('/rune/840000:3');
    // Some indexes identify a rune by its spaced name instead.
    expect(open({ protocolId: 'runes', assetId: 'UNCOMMON.GOODS' })).toBe('/rune/UNCOMMONGOODS');
    expect(open({ protocolId: 'runes', assetId: 'UNCOMMON•GOODS' })).toBe('/rune/UNCOMMONGOODS');
    expect(open({ protocolId: 'ordinals', assetId: ID, assetKind: 'inscription' })).toBe('/inscription/' + ID);
    expect(open({ protocolId: 'rare_sats', assetId: '1968750000000000', assetKind: 'sat' })).toBe('/sat/1968750000000000');
  });

  it('opens the exact token in the market otherwise, letter case and signs kept', () => {
    expect(open(token('brc20', 'ordi'))).toBe('https://bitcoinuniverse.io/trade/brc20/ordi');
    expect(open(token('tap', 'TRAC'))).toBe('https://bitcoinuniverse.io/trade/tap/TRAC');
    expect(open(token('src20', 'STAMP'))).toBe('https://bitcoinuniverse.io/trade/src20/STAMP');
    expect(open(token('arc20', 'atom'))).toBe('https://bitcoinuniverse.io/trade/arc20/atom');
    expect(open(token('op_return', 'A/B 50%?'))).toBe('https://bitcoinuniverse.io/trade/op_return/A%2FB%2050%25%3F');
    expect(open(token('alkanes', 'DIESEL', '2:0'))).toBe('https://bitcoinuniverse.io/trade/alkanes/2%3A0');
  });

  it('never leads from a test network, or another chain, to a real market', () => {
    expect(open(token('brc20', 'ordi'), 'bitcoin', 'signet')).toBeNull();
    expect(open(token('alkanes', null, '2:0'), 'bitcoin', 'testnet4')).toBeNull();
    expect(open(token('tap', 'TRAC'), 'dogecoin')).toBeNull();
    // The rune page itself exists for every network Explorer reads.
    expect(open({ protocolId: 'runes', assetId: '1:0' }, 'bitcoin', 'signet')).toBe('/rune/1:0');
  });

  it('stays plain text when the token is not certain', () => {
    expect(open(null)).toBeNull();
    for (const ticker of [null, '', ' ', '.', '..']) {expect(open(token('brc20', ticker, 'some-id'))).toBeNull();}
    expect(open(token('dust20', 'dust'))).toBeNull();
    expect(open({ protocolId: 'tap', assetId: 'x', ticker: 'x', assetKind: 'non-fungible' })).toBeNull();
    for (const id of ['840000', '840000:3/x', '-1:3', 'dog', '..', 'A'.repeat(29)]) {expect(open({ protocolId: 'runes', assetId: id })).toBeNull();}
    expect(open({ protocolId: 'ordinals', assetId: 'i0', assetKind: 'inscription' })).toBeNull();
    expect(open({ protocolId: 'alkanes', assetId: 'DIESEL', ticker: 'DIESEL', assetKind: 'fungible' })).toBeNull();
  });
});
