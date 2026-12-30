import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Older WebKit (iPhone on iOS 18) closes the whole page when the phone is turned
 * and a style asks for the size of a container. It closed eight of our pages, so
 * no style may do that. A width rule, or measuring in the component, works.
 */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) { return files(path); }
  return /\.(scss|css|html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') ? [path] : [];
});
const asks = (source: string): boolean =>
  /container-type\s*:|@container\b|(?<![\w-])container\s*:[^;{}]*\/\s*(inline-)?size|\d(cqw|cqh|cqi|cqb|cqmin|cqmax)\b/.test(source);

describe('no style asks for the size of a container', () => {
  it('finds each way to write it', () => {
    ['a { container-type: size; }', '@container (max-width: 9px) {}', 'a { container: art / inline-size; }', 'a { width: calc(100cqw / 2); }']
      .forEach((source) => expect(asks(source)).toBe(true));
    ['.container-xl { color: red; }', '#blockchain-container::-webkit-scrollbar {}', "{ container: 'body' }"]
      .forEach((source) => expect(asks(source)).toBe(false));
  });

  it('has none in the app', () => {
    const root = join(process.cwd(), 'src');
    expect(files(root).filter((path) => asks(readFileSync(path, 'utf8'))).map((path) => path.slice(root.length + 1))).toEqual([]);
  });
});
