import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROTOCOL_LOGOS } from '@app/universe/protocol-badge/protocol-badge.component';
import { changedValue, coins, doubt, exact, missingProtocols, plain, protocol, verdictWords } from './receipt-words';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

describe('payment page words', () => {
  it('has words for every code the invoice and transaction tools can return', () => {
    for (const [file, types] of [['./invoice-matcher.ts', ['InvoiceMatchStatus', 'DestinationDiagnosisStatus', 'InvoiceCheckFinding']], ['./psbt-rbf-inspector.ts', ['PsbtInspectionStatus', 'PsbtInspectionFinding']]] as const) {
      const source = read(file);
      for (const type of types) {
        const codes = source.slice(source.search(new RegExp(`export (type|interface) ${type}\\b`))).split(';')[0].match(/'[A-Z_]+'/g) ?? [];
        expect(codes.length, type).toBeGreaterThan(3);
        for (const code of codes) { expect(plain(code.slice(1, -1)), code).not.toBe('Not known'); }
      }
    }
  });
  it('never prints a code it does not know', () => {
    for (const code of ['SOMETHING_NEW', 'constructor', '', null, undefined]) { expect(plain(code)).toBe('Not known'); }
    expect(changedValue('SAFE_BTC_SPEND', false)).toBe('Tokens not checked');
  });
  it('says a check is not available while it is off, but still names a found token', () => {
    expect(verdictWords('SAFE_BTC_SPEND', false)).toBe('Tokens not checked');
    expect(verdictWords('UNVERIFIED_LAG_GAP', false)).toBe('Tokens not checked');
    expect(verdictWords('HOLD_CONFIRMED_ASSET', false)).toBe('Contains a token');
    expect(verdictWords('UNVERIFIED_LAG_GAP', true)).toBe('Not known yet');
  });
  it('labels every token that is not proven, even one with no proof at all', () => {
    expect(doubt('provisional')).toBe('Not final yet');
    expect(doubt('conflicting')).toBe('Sources disagree');
    for (const state of ['unavailable', 'unsupported', 'verified_absent', 'something-new', null, undefined]) { expect(doubt(state)).toBe('Not proven yet'); }
  });
  it('keeps amounts exact and never turns a missing one into zero', () => {
    expect(coins('1000', 'bitcoin')).toBe('0.00001 BTC');
    expect(coins('2100000000000000', 'bitcoin')).toBe('21,000,000 BTC');
    expect(coins('0', 'dogecoin')).toBe('0 DOGE');
    for (const missing of [null, undefined, '', '-1', 'x']) { expect(exact(missing, 8)).toBeNull(); }
  });
  it('shows an unknown protocol by its own name, without a logo', () => {
    expect(protocol('BRC-20')).toEqual({ name: 'BRC-20', logo: { src: '/resources/universe/protocols/brc20.png', tile: 'light' } });
    expect(protocol('ordinals').logo?.tile).toBe('dark');
    expect(protocol('new-one')).toEqual({ name: 'new-one', logo: null });
  });
  it('has a proper name for every protocol that has a logo', () => {
    for (const id of Object.keys(PROTOCOL_LOGOS)) { expect(protocol(id).name, id).toMatch(/^[A-Z]/); }
  });
  it('names each protocol without an answer once, and never an internal source', () => {
    // The sources of a live answer of 2026-12-23, as the page receives them.
    const names = missingProtocols([
      { protocol: 'ordinals, rare_sats, runes' }, { protocol: 'atomicals_nft, realms, subrealms' },
      { protocol: 'protocol-authority' }, { protocol: 'ordinals, runes, rare_sats' },
    ]).map((entry) => entry.name);
    expect(names).toEqual(['Ordinals', 'Rare Sats', 'Runes', 'Atomicals NFTs', 'Realms', 'Subrealms', 'Other tokens']);
    expect(missingProtocols([])).toEqual([]);
  });
});
