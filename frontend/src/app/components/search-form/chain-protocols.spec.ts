import { describe, expect, it } from 'vitest';
import { chainProtocolMatches } from '@components/search-form/chain-protocols';

const list = [
  { id: 'runes', chain: 'bitcoin', displayName: 'Runes', aliases: [] },
  { id: 'zerdinals', chain: 'zcash', displayName: 'Zordinals', aliases: ['universe-zerdinals'] },
  { id: 'zrunes', chain: 'zcash', displayName: 'ZRunes', aliases: [] },
] as never;

describe('protocols of the chain on screen', () => {
  it('finds Zordinals by the new name, the old name and a beginning', () => {
    for (const text of ['Zordinals', 'zord', 'Zerdinals', 'zerd']) {
      expect(chainProtocolMatches(text, 'zcash', list)).toEqual([
        { universeRoute: ['/zcash/protocols/zerdinals'], kind: 'protocol', kindLabel: 'zcash protocol', label: 'Zordinals', verified: false },
      ]);
    }
  });
  it('offers nothing from another chain', () => {
    expect(chainProtocolMatches('runes', 'zcash', list)).toEqual([]);
  });
});
