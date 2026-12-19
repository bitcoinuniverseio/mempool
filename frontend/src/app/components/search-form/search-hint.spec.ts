import { describe, expect, it } from 'vitest';
import { searchTypingHint } from './search-hint';

describe('searchTypingHint', () => {
  it('stays quiet for empty input or when something already matches', () => {
    expect(searchTypingHint('', 900000, false)).toBe('');
    expect(searchTypingHint('bc1q', 900000, true)).toBe('');
  });

  it('explains a block number that is not mined yet', () => {
    expect(searchTypingHint('990000', 980715, false)).toBe('Block 990,000 has not been mined yet. The latest is 980,715.');
    expect(searchTypingHint('100', 980715, false)).toBe('');
  });

  it('counts characters for a partial transaction or block ID', () => {
    expect(searchTypingHint('00000000000000000002', 1, false)).toBe('Looks like a transaction or block ID. Paste all 64 characters (20 so far).');
    expect(searchTypingHint('a'.repeat(70), 1, false)).toBe('A transaction or block ID has 64 characters. This one has 70.');
  });

  it('recognises a partial address', () => {
    expect(searchTypingHint('bc1q', 1, false)).toBe('Looks like a Bitcoin address. Keep typing or paste the full address.');
    expect(searchTypingHint('1A1zP1eP', 1, false)).toBe('Looks like a Bitcoin address. Keep typing or paste the full address.');
  });

  it('falls back to a plain suggestion for unknown text', () => {
    expect(searchTypingHint('zzzz', 1, false)).toBe('No match yet. Try a block number, a transaction ID, an address or a name like Runes.');
    expect(searchTypingHint('zz', 1, false)).toBe('');
  });
});
