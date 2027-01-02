import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join(__dirname, ...path), 'utf8');

describe('the top of the home and chain pages', () => {
  const sheets = {
    home: read('universe-showcase.component.scss'),
    chain: read('..', 'chain-showcase', 'chain-showcase.component.scss'),
  };

  for (const [name, styles] of Object.entries(sheets)) {
    it(`stands still and draws no decoration on the ${name} page`, () => {
      expect(styles).not.toMatch(/@keyframes|animation: (?!none)/);
      expect(styles).not.toMatch(/(radial|linear|conic)-gradient\(/);
      expect(styles).not.toMatch(/backdrop-filter|filter: blur|text-shadow/);
    });
  }
});
