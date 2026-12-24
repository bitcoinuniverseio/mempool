import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A role on a link replaces the link. Marked as a list item, a picture that
 * opens a collection was read out as plain text, with no hint that it opens.
 */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return files(path);
  return /\.component\.(html|ts)$/.test(entry.name) ? [path] : [];
});
const hidden = (template: string): string[] =>
  (template.match(/<a\s(?:"[^"]*"|'[^']*'|[^'">])*>/g) ?? []).filter((tag) => /\srole="(listitem|list|presentation|none)"/.test(tag));

describe('links stay links', () => {
  it('finds a link that a role has replaced', () => {
    expect(hidden('<a class="x" [hidden]="a > b" role="listitem" href="/y">')).toHaveLength(1);
    expect(hidden('<li role="listitem"><a href="/y">y</a></li>')).toHaveLength(0);
  });

  it('has none in the app but the page #207 is rewriting', () => {
    const root = join(process.cwd(), 'src/app');
    const found = files(root).filter((path) => hidden(readFileSync(path, 'utf8')).length).map((path) => path.slice(root.length + 1));
    // #207 rewrites the item grid of this page. Remove the line once that is fixed there.
    expect(found).toEqual(['universe/hub/pages/collection-page.component.html']);
  });
});
