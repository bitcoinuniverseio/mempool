import { describe, expect, it } from 'vitest';
import { pageBrandFor } from './page-brand';

describe('pageBrandFor', () => {
  it('matches whole path segments, longest prefix first', () => {
    expect(pageBrandFor('/lightning/reliability')?.name).toBe('Lightning');
    expect(pageBrandFor('/mining/decentralized/braidpool')?.name).toBe('Braidpool');
    expect(pageBrandFor('/mining/decentralized')).toBeNull();
    expect(pageBrandFor('/nodes')).toBeNull();
    expect(pageBrandFor('/node/security?x=1')?.name).toBe('Bitcoin Core');
  });

  it('leaves pages about many projects, and the home page, without a mark', () => {
    expect(pageBrandFor('/')).toBeNull();
    expect(pageBrandFor('/swaps')).toBeNull();
    expect(pageBrandFor('/ecash')).toBeNull();
  });
});
