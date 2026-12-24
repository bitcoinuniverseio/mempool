import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the orbit on the home and chain pages', () => {
  const styles = readFileSync(join(__dirname, 'universe-showcase.component.scss'), 'utf8');

  it('comes to rest within five seconds', () => {
    const turns = [...styles.matchAll(/animation: orbit-in ([\d.]+)s([^;]*);/g)];
    expect(turns).toHaveLength(2);
    for (const [, seconds, rest] of turns) {
      expect(Number(seconds)).toBeLessThanOrEqual(5);
      expect(rest).not.toContain('infinite');
    }
  });

  it('does not move at all for a reader who asked for less motion', () => {
    expect(styles).toMatch(/prefers-reduced-motion: reduce\) \{\s*[^{]*\.spin, \.sat-body \{ animation: none; \}/);
  });
});
