import { describe, expect, it } from 'vitest';
import { factsOf } from './fact-list';

describe('factsOf', () => {
  it('says fields and values in plain words', () => {
    const facts = factsOf({ rpc_auth_type: 'cookie', tor_enabled: true, last_seen_at: '2026-09-04T05:30:00Z', evidence_state: 'not_checked', height: 864195 });
    expect(facts.map((f) => f.text)).toEqual(['cookie', 'Yes', '2026-09-04 05:30 UTC', 'Not checked', '864,195']);
    expect(facts.every((f) => !/_/.test(f.label))).toBe(true);
  });

  it('leaves out fields with nothing in them', () => {
    expect(factsOf({ a: null, b: [], c: '', d: {}, e: { f: undefined } })).toEqual([]);
    expect(factsOf(null)).toEqual([]);
  });

  it('joins short lists and nests records', () => {
    const facts = factsOf({ versions: ['v28', 'v29'], peers: [{ host: 'a' }, { host: 'b' }] });
    expect(facts[0].text).toBe('v28, v29');
    expect(facts[1].text).toBeNull();
    expect(facts[1].groups.map((g) => g[0].text)).toEqual(['a', 'b']);
  });

  it('keeps hashes in the data typeface', () => {
    expect(factsOf({ hash: 'ab'.repeat(32) })[0].code).toBe(true);
    expect(factsOf({ name: 'Bitcoin Core' })[0].code).toBe(false);
  });
});
