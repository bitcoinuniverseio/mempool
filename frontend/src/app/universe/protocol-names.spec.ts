import { describe, expect, it } from 'vitest';
import { shownProtocolName, withShownNames } from './protocol-names';
import { matchProtocols } from './universe-identifier';

describe('protocol names', () => {
  const rows = [
    { id: 'zerdinals', aliases: ['universe-zerdinals'], displayName: 'Zerdinals', shortName: 'Zerdinals' },
    { id: 'zrunes', aliases: [], displayName: 'ZRunes', shortName: 'ZRunes' },
  ];

  it('shows Zordinals and leaves the id and every other row alone', () => {
    expect(withShownNames(rows)).toEqual([{ ...rows[0], displayName: 'Zordinals', shortName: 'Zordinals' }, rows[1]]);
    expect(shownProtocolName('zerdinals', 'Zerdinals')).toBe('Zordinals');
    expect(shownProtocolName('zrunes', 'ZRunes')).toBe('ZRunes');
  });

  it('finds it by the new and by the old spelling', () => {
    for (const query of ['zordinals', 'Zerdinals', 'zord', 'zerd']) {
      expect(matchProtocols(query, withShownNames(rows)).map((match) => match.value)).toEqual(['zerdinals']);
    }
  });
});
