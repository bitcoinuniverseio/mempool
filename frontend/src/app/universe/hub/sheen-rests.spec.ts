import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** What an endless animation may change without the page being painted again on every frame. */
const FREE = ['transform', 'opacity'];

/** The text of the block that opens after `start`, up to its own closing brace. */
function block(styles: string, start: number): string {
  let depth = 0;
  for (let i = styles.indexOf('{', start); i < styles.length; i++) {
    if (styles[i] === '{') { depth++; }
    if (styles[i] === '}' && --depth === 0) { return styles.slice(start, i + 1); }
  }
  return styles.slice(start);
}

describe('animations that go on while a place waits for its art', () => {
  for (const file of ['hub/_hub.scss', 'hub/hub-art.component.ts', 'art/art-wall.component.scss', 'pulse/pulse.component.scss']) {
    it(`only move or fade in ${file}`, () => {
      const styles = readFileSync(join(__dirname, '..', file), 'utf8');
      const endless = [...styles.matchAll(/animation: ([\w-]+)[^;]*\binfinite\b/g)].map(match => match[1]);
      expect(endless.length).toBeGreaterThan(0);
      for (const name of endless) {
        const start = styles.indexOf(`@keyframes ${name} {`);
        expect(start, name).toBeGreaterThan(-1);
        const body = block(styles, start);
        const changed = [...body.matchAll(/[{;]\s*([a-z-]+):/g)].map(match => match[1]);
        expect(changed.length, name).toBeGreaterThan(0);
        expect(changed.filter(property => !FREE.includes(property)), name).toEqual([]);
      }
    });
  }
});
