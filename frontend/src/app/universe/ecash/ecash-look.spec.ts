import { describe, expect, it } from 'vitest';
import { GuardiansComponent, canOf, hostOf, worth } from './ecash-look';

describe('what ecash is worth', () => {
  it('reads every currency in its smallest unit, as the Cashu rules say', () => {
    expect([worth('10', 'sat'), worth('1', 'sat'), worth('1234567', 'sat'), worth('250', 'btc')]).toEqual(['10 sats', '1 sat', '1,234,567 sats', '250 sats']);
    expect([worth('100', 'usd'), worth('5', 'eur'), worth('123456', 'usdc'), worth('500', 'jpy'), worth('1', 'bhd')]).toEqual(['1.00 USD', '0.05 EUR', '1,234.56 USDC', '500 JPY', '0.001 BHD']);
    expect([worth('1500', 'msat'), worth('1000', 'msat'), worth('7', 'msat')]).toEqual(['1.5 sats', '1 sat', '0.007 sats']);
  });

  it('never guesses: an unknown currency keeps its raw number, and huge amounts stay exact', () => {
    expect(worth('100', 'xyz')).toBe('100 xyz');
    expect(worth('100', 'unit not declared')).toBe('100 (currency not stated)');
    expect(worth('18446744073709551615', 'sat')).toBe('18,446,744,073,709,551,615 sats');
    expect(worth('-1', 'sat')).toBe('Not known');
  });

  it('says what a mint can do only when the mint said so', () => {
    expect(canOf(null)).toBeNull();
    expect(canOf([4, 11])!.filter(c => c.yes).map(c => c.name)).toEqual(['Fill it over Lightning', 'Lock it to one person']);
  });

  it('draws the group only from numbers that can be true', () => {
    const g = new GuardiansComponent();
    g.need = 4; g.of = 5; expect(g.shown).toEqual([true, true, true, true, false]);
    g.need = 6; expect(g.known).toBe(false);
    g.need = null; expect(g.shown).toEqual([]);
  });

  it('shows the part of an address a person knows', () => {
    expect([hostOf('https://8333.space:3338/'), hostOf('wss://fedimintd.mplsfed.foo/'), hostOf('nonsense')]).toEqual(['8333.space:3338', 'fedimintd.mplsfed.foo', 'nonsense']);
  });
});
