import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// One bad placeholder in one phrase fails the whole localized build, minutes in.
describe.each(['es', 'pt', 'zh'])('shipped locale %s', (locale) => {
  const file = readFileSync(resolve(process.cwd(), `src/locale/messages.${locale}.xlf`), 'utf8');
  const ids = (text = ''): string[] => [...text.matchAll(/<x id="([^"]+)"/g)].map((match) => match[1]);

  it('only names placeholders the build accepts', () => {
    expect(ids(file).filter((id) => !/^\w+$/.test(id))).toEqual([]);
  });

  it('never uses a placeholder its source phrase does not have', () => {
    const wrong = [...file.matchAll(/<trans-unit id="([^"]+)"[\s\S]*?<\/trans-unit>/g)].filter(([unit]) => {
      const source = new Set(ids(unit.match(/<source>([\s\S]*?)<\/source>/)?.[1]));
      return ids(unit.match(/<target[^>]*>([\s\S]*?)<\/target>/)?.[1]).some((id) => !source.has(id));
    }).map((match) => match[1]);
    expect(wrong).toEqual([]);
  });
});
