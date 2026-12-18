import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEARCH_KIND_ICONS, searchKindIcon } from './search-kind-icon';

const shared = readFileSync(resolve(__dirname, '../../shared/shared.module.ts'), 'utf8');
const registered = new Set<string>();
for (const call of shared.match(/library\.addIcons\(([^)]*)\)/g) || []) {
  for (const name of call.replace(/library\.addIcons\(|\)/g, '').split(',')) { registered.add(name.trim()); }
}
const constName = (icon: string) => 'fa' + icon.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');

describe('search kind icons', () => {
  it('only uses icons registered in SharedModule', () => {
    for (const icon of SEARCH_KIND_ICONS) {
      expect(registered.has(constName(icon)), constName(icon)).toBe(true);
    }
  });

  it('maps every kind into the known set, falling back to an arrow', () => {
    for (const kind of ['block', 'transaction', 'inscription-number', 'rune-name', 'sat', 'protocol', 'dogecoin-address', 'intent', undefined]) {
      expect(SEARCH_KIND_ICONS as readonly string[]).toContain(searchKindIcon(kind)[1]);
    }
    expect(searchKindIcon('intent')).toEqual(['fas', 'arrow-right']);
  });
});
