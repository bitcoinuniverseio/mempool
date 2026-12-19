import { describe, expect, it } from 'vitest';
import { foundCopy } from './found-copy';

describe('foundCopy', () => {
  it('names the chain for one address', () => {
    expect(foundCopy(['bitcoin'])).toBe('Bitcoin address found');
  });
  it('counts addresses on one chain', () => {
    expect(foundCopy(['dogecoin', 'dogecoin'])).toBe('2 Dogecoin addresses found');
  });
  it('breaks down a mixed list', () => {
    expect(foundCopy(['bitcoin', 'zcash', 'bitcoin'])).toBe('3 addresses found: 2 Bitcoin, 1 Zcash');
  });
  it('says nothing for an empty list', () => {
    expect(foundCopy([])).toBe('');
  });
});
