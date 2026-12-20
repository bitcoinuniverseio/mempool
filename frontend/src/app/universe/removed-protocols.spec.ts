import { describe, expect, it } from 'vitest';
import { isRemovedProtocol, withoutRemovedProtocols } from './removed-protocols';

describe('removed protocols', () => {
  it('names ANIMA, PATINA and TANDEM in any case', () => {
    expect(['anima', 'PATINA', 'Tandem'].every(isRemovedProtocol)).toBe(true);
    expect(isRemovedProtocol('ordinals')).toBe(false);
    expect(isRemovedProtocol(null)).toBe(false);
  });

  it('drops removed registry rows and keeps the rest in order', () => {
    const rows = [{ id: 'ordinals' }, { id: 'anima' }, { id: 'runes' }, { id: 'patina' }, { id: 'tandem' }];
    expect(withoutRemovedProtocols(rows).map(row => row.id)).toEqual(['ordinals', 'runes']);
  });

  it('drops sources that only serve removed protocols and trims shared ones', () => {
    const sources = [
      { authorityId: 'index-anima', protocols: ['anima'] },
      { authorityId: 'mixed', protocols: ['tandem', 'tap'] },
      { authorityId: 'ord', protocols: ['ordinals'] },
    ];
    expect(withoutRemovedProtocols(sources)).toEqual([
      { authorityId: 'mixed', protocols: ['tap'] },
      { authorityId: 'ord', protocols: ['ordinals'] },
    ]);
  });
});
