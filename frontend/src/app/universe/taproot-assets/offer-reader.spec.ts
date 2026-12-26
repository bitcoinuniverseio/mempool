import { describe, expect, it } from 'vitest';
import { CHAINS, findOffer, insteadOfOffer, offerSays, priceOf, readOffer } from './offer-reader';

const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const bytes = (h: string): number[] => h.match(/../g)?.map((x) => parseInt(x, 16)) ?? [];
const utf = (t: string): number[] => [...new TextEncoder().encode(t)];
/** Writes an offer from its fields, so each rule can be broken one at a time. */
const offer = (...list: [number, number[]][]): string => {
  const raw = list.flatMap(([type, value]) => [type, value.length, ...value]); let held = 0, bits = 0, out = 'lno1';
  for (const b of raw) { held = (held << 8 | b) & 0xffff; bits += 8; while (bits >= 5) { bits -= 5; out += LETTERS[held >> bits & 31]; } }
  return out + (bits ? LETTERS[held << 5 - bits & 31] : '');
};
const key: [number, number[]] = [22, bytes('02eec7245d6b7d2ccb30380bfbe2a3648cd7a942653f5aa340edcea1f283686619')];
const coffee: [number, number[]] = [10, utf('Coffee')];

describe('reading a Lightning offer on the device', () => {
  it('reads the examples of the standard', () => {
    const bare = readOffer('lno1zcss9mk8y3wkklfvevcrszlmu23kfrxh49px20665dqwmn4p72pksese')!;
    expect(bare).toMatchObject({ what: null, who: null, amount: null, most: null, endsAt: null, hidden: false, chains: [CHAINS['mainnet']], newer: false });
    expect(offer(key)).toBe(bare.text);
    expect(readOffer('lno1pgx9getnwss8vetrw3hhyuckyypwa3eyt44h6txtxquqh7lz5djge4afgfjn7k4rgrkuag0jsd5xvxg')?.what).toBe('Test vectors');
  });
  it('reads price, seller, end and quantity', () => {
    const o = readOffer(offer([8, [0x98, 0x96, 0x80]], coffee, [14, [0x7a, 0, 0, 0]], [18, utf('Café Zürich')], [20, [5]], key))!;
    expect(o).toMatchObject({ what: 'Coffee', who: 'Café Zürich', amount: 10_000_000n, most: 5n, endsAt: 0x7a000000 * 1000 });
    expect(priceOf(o)).toBe('10,000 sats');
    expect(priceOf(readOffer(offer([6, utf('USD')], [8, [1, 0xf4]], coffee, key))!)).toBe('$5.00');
    expect([priceOf({ amount: null, currency: null }), priceOf({ amount: 1500n, currency: null }), priceOf({ amount: 1000n, currency: null }), priceOf({ amount: 500n, currency: 'JPY' })]).toEqual(['You choose', '1.5 sats', '1 sat', '¥500']);
  });
  it('finds the offer in a payment link, split text and capital letters', () => {
    const text = offer(coffee, key);
    for (const pasted of ['lightning:' + text, 'bitcoin:?lno=' + text + '&x=1', text.slice(0, 20) + '+\n  ' + text.slice(20), text.toUpperCase()]) { expect(readOffer(pasted)?.what).toBe('Coffee'); }
    expect(findOffer('BITCOIN:?LNO=LNO1ABC')).toBe('LNO1ABC');
  });
  it('never makes facts out of a broken offer', () => {
    const whole = offer([8, [1]], coffee, key);
    const broken = ['', 'lno1', 'lno1test', whole.slice(0, -5), whole + 'q', whole.slice(0, 9).toUpperCase() + whole.slice(9), whole.replace('lno1', 'lnr1'), offer(coffee), offer([8, [1]], key), offer([8, [0, 1]], coffee, key), offer([6, utf('USD')], coffee, key), offer(coffee, [8, [1]], key), offer(coffee, [22, key[1].slice(1)]), offer([10, [0xff]], key), offer([2, [1, 2]], key), offer([16, []])];
    for (const text of broken) { expect(readOffer(text), text).toBeNull(); }
  });
  it('says first whether it can be paid', () => {
    const now = 1_800_000_000_000, says = (o: string, n = ''): string => offerSays(readOffer(o)!, n, now).says;
    expect(offerSays(readOffer(offer(coffee, key))!, '', now)).toEqual({ good: true, says: 'This offer is open' });
    expect(says(offer(coffee, [14, [1]], key))).toBe('This offer has ended');
    expect(says(offer(coffee, key), 'signet')).toBe('This offer is for another network');
    expect(says(offer([2, bytes(CHAINS['signet'])], coffee, key), 'signet')).toBe('This offer is open');
    expect(says(offer(coffee, key, [30, [1]]))).toBe('Your wallet may be too old for this offer');
    expect(says(offer(coffee, [12, [1]], key))).toBe('Your wallet may be too old for this offer');
    expect(says(offer(coffee, [12, [2]], key))).toBe('This offer is open');
  });
  it('tells people what they pasted instead', () => {
    expect(insteadOfOffer('lnbc10u1p')).toContain('an invoice');
    expect(insteadOfOffer('me@wallet.com')).toContain('Lightning address');
    expect(insteadOfOffer('lno1test')).toContain('not a whole offer');
  });
  it('knows the first block of every network', () => {
    const turned = (h: string): string => h.match(/../g)!.reverse().join('');
    expect(turned(CHAINS['mainnet'])).toBe('000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f');
    expect(turned(CHAINS['signet'])).toBe('00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6');
    expect(turned(CHAINS['testnet'])).toBe('000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943');
    expect(turned(CHAINS['testnet4'])).toBe('00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043');
    expect(turned(CHAINS['regtest'])).toBe('0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206');
  });
});
