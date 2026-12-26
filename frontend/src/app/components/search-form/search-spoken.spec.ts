import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { rowName, SearchResultsComponent } from './search-results/search-results.component';

const key = (name: string): KeyboardEvent => ({ key: name, preventDefault: vi.fn() }) as unknown as KeyboardEvent;

function list(over: Record<string, unknown>): SearchResultsComponent {
  const page = Object.create(SearchResultsComponent.prototype) as SearchResultsComponent;
  Object.assign(page, { focusFirst: true, activeIdx: 0, results: { searchText: 'fou', hashQuickMatch: 0, addresses: [], pools: [], nodes: [], channels: [], otherNetworks: [], ...over } });
  page.ngOnChanges();
  return page;
}

describe('search list for people who cannot see the highlight', () => {
  it('says the row the arrow keys reach, and stays quiet until then', () => {
    const page = list({ pools: [{ name: 'Foundry USA' }], universe: [{ label: 'Runes', kindLabel: 'Protocol' }] });
    expect(page.spoken).toBe('');
    page.handleKeyDown(key('ArrowDown')); expect(page.spoken).toBe('Runes, Protocol');
    page.handleKeyDown(key('ArrowUp')); expect(page.spoken).toBe('Foundry USA');
    page.ngOnChanges(); expect(page.spoken).toBe('');
  });
  it('says the instant answer when the keys go back up to it', () => {
    const page = list({ liveAnswer: { title: 'Fees now', value: '2.6 sat/vB', route: ['/'] }, pools: [{ name: 'Foundry USA' }] }); page.focusFirst = false;
    page.handleKeyDown(key('ArrowDown')); expect(page.spoken).toBe('Foundry USA');
    page.handleKeyDown(key('ArrowUp')); expect(page.spoken).toBe('Fees now: 2.6 sat/vB');
  });
  it('has a name for every kind of row and none for an empty list', () => {
    expect([rowName('bc1q'), rowName({ alias: 'ACINQ' }), rowName({ short_id: '1x2x3' }), rowName({ address: 'tb1q', network: 'testnet' })]).toEqual(['bc1q', 'ACINQ', '1x2x3', 'tb1q, testnet']);
    expect(rowName(undefined)).toBe('');
  });
});
