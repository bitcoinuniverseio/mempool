import { DefaultUrlSerializer, defaultUrlMatcher } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { ABSP_LINKS } from './absp-links';
import { DBTC_LAUNCH as TX, DBTC } from './absp';

/** Where the first matching link sends an address, or null when Bitcoin's own pages keep it. */
function target(url: string): string | null {
  const group = new DefaultUrlSerializer().parse(url).root.children.primary;
  for (const route of ABSP_LINKS) {
    const match = (route.matcher ?? defaultUrlMatcher)(group.segments, group, route);
    if (match && match.consumed.length === group.segments.length) { return '/' + String(route.redirectTo).replace(/:(\w+)/g, (_, name) => match.posParams[name].path); }
  }
  return null;
}

describe('links to ABSP pages', () => {
  it('sends every known form of a token or receipt link to its page', () => {
    for (const url of ['/absp', '/explorer/absp']) { expect(target(url)).toBe('/protocols/absp'); }
    for (const url of ['/dbtc', '/absp/dbtc', '/explorer/absp/dbtc']) { expect(target(url)).toBe('/protocols/absp/dbtc'); }
    for (const at of ['/absp/', '/absp/contract/', '/explorer/absp/', '/explorer/absp/contract/']) { expect(target(at + DBTC.address)).toBe('/protocols/absp/' + DBTC.address); }
    for (const at of ['/tx/', '/receipt/', '/absp/tx/', '/explorer/absp/tx/']) { expect(target(at + TX)).toBe('/protocols/absp/tx/' + TX); }
  });
  it('leaves Bitcoin links alone', () => {
    for (const url of ['/tx/' + 'ab'.repeat(32), '/receipt/' + 'ab'.repeat(32), '/receipt', '/tx/push', '/tx/0x12', '/explorer/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', '/address/x']) { expect(target(url)).toBeNull(); }
  });
});
