import { describe, expect, it } from 'vitest';
import { zordinalsLink } from './zordinals-link';

const ID = 'a'.repeat(64) + 'i0';
const live = { network: 'mainnet', lens: 'zord' };

describe('the same Zcash asset in Zordinals', () => {
  it('carries the exact asset', () => {
    expect(zordinalsLink('zrc20', 'ZERO', live)).toBe('https://zordinals.run/tokens/ZERO');
    expect(zordinalsLink('zrc20', 'a/b?', live)).toBe('https://zordinals.run/tokens/a%2Fb%3F');
    expect(zordinalsLink('zrunes', '3488585:43', { network: 'mainnet' })).toBe('https://zordinals.run/zrunes/3488585:43');
    expect(zordinalsLink('zerdinals', ID, { network: 'mainnet' })).toBe('https://zordinals.run/zerdinal/' + ID);
  });

  it('never leads a test asset, or an uncertain one, to the market', () => {
    expect(zordinalsLink('zrc20', 'ZERO', { network: 'testnet', lens: 'zord' })).toBeNull();
    expect(zordinalsLink('zrc20', 'ZERO', { network: 'mainnet', lens: 'zecscriptions' })).toBeNull();
    expect(zordinalsLink('zrc20', '..', live)).toBeNull();
    expect(zordinalsLink('zrunes', 'GLASS', live)).toBeNull();
    expect(zordinalsLink('zerdinals', '1', live)).toBeNull();
    expect(zordinalsLink('drc20', 'doge', live)).toBeNull();
    expect(zordinalsLink('zrunes', '1:0', null)).toBeNull();
  });
});
