import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The router follows one relative redirect and then stops. A redirect to an
 * address that is itself a redirect ends on an error page, and nothing warns.
 */
describe('old addresses', () => {
  const source = readFileSync(join(__dirname, '../master-page.module.ts'), 'utf8');
  const redirects = [...source.matchAll(/path: '([^']*)'[^{}]*?redirectTo: '([^']*)'/g)].map(([, from, to]) => ({ from, to }));

  it('finds them', () => expect(redirects.length).toBeGreaterThan(10));

  it('lead straight to a page, never to another redirect', () => {
    const from = new Set(redirects.map(redirect => redirect.from));
    expect(redirects.filter(redirect => !redirect.to.startsWith('/') && from.has(redirect.to))).toEqual([]);
  });
});
