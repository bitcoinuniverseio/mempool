import { describe, expect, it } from 'vitest';
import { sizedArt } from './art-size';

describe('sizedArt', () => {
  it('asks our own artwork routes for a page-sized copy', () => {
    expect(sizedArt('/hub-ext/a/b', 'small')).toMatch(/[?&]w=240$/);
    expect(sizedArt('/api/v1/art/etching/' + 'a'.repeat(64), 'medium')).toMatch(/[?&]w=480$/);
  });
  it('leaves other addresses alone', () => {
    expect(sizedArt('/resources/universe/protocols/tap.png', 'small')).toBe('/resources/universe/protocols/tap.png');
  });
});
