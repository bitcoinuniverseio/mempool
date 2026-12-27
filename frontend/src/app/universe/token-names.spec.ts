import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? files(path) : /\.(scss|css|ts|html)$/.test(entry.name) && !/\.spec\.ts$/.test(entry.name) ? [path] : [];
});

describe('colour and size names', () => {
  it('has a value for every --u- name that a screen asks for', () => {
    const known = new Set<string>();
    const asked = new Map<string, string>();
    // The print sheet sets its own values, which no screen can see.
    for (const path of files(join(process.cwd(), 'src'))) {
      const text = readFileSync(path, 'utf8');
      if (!/portfolio-print/.test(path)) {
        for (const match of text.matchAll(/(--u-[a-z0-9-]+)['"]?\s*:/g)) { known.add(match[1]); }
        for (const match of text.matchAll(/\[style\.(--u-[a-z0-9-]+)\]|setProperty\(\s*['"](--u-[a-z0-9-]+)/g)) { known.add(match[1] ?? match[2]); }
      }
      for (const match of text.matchAll(/var\((--u-[a-z0-9-]+)(?!#)[\s,)]/g)) { asked.set(match[1], path); }
    }
    expect([...asked].filter(([name]) => !known.has(name)).map(([name, path]) => `${name} in ${path}`)).toEqual([]);
  });
});
