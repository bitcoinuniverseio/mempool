import { describe, expect, it } from 'vitest';

import { MAXIMUM_IMPORT_ROWS, importJson, isSecretLike, splitCsvRows } from './workspace-import';

describe('importJson', () => {
  it('reads a list of entries', () => {
    const json = JSON.stringify([{
      address: 'bc1qexample000000000000', chain: 'bitcoin', network: 'mainnet', label: 'main', group: 'hot',
    }]);
    const result = importJson(json);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].label).toBe('main');
  });

  it('leaves the chain open when the file does not name it', () => {
    expect(importJson(JSON.stringify([{ address: 'bc1qexample000000000000' }])).entries[0]).toMatchObject({ chain: '', network: '' });
  });

  it('names a bad row and keeps going', () => {
    const result = importJson(JSON.stringify([{ address: 'bc1qexample000000000000' }, { address: 'tooshort' }]));
    expect(result.entries).toHaveLength(1);
    expect(result.rejections).toEqual([{ row: 2, reason: 'The address is not the shape of an address.' }]);
  });

  it('refuses key material before reading it in', () => {
    const result = importJson(JSON.stringify([{ address: '5Kb8kLf9zgWQnogidDA76MzPL6TsZZY36hWXMssSzNydYXYB9KF' }]));
    expect(result.entries).toHaveLength(0);
    expect(result.rejections[0].reason).toContain('key material');
  });

  it('marks a repeated row as repeated, not as wrong', () => {
    const row = { address: 'bc1qexample000000000000' };
    expect(importJson(JSON.stringify([row, row])).rejections).toEqual([expect.objectContaining({ row: 2, duplicate: true })]);
  });

  it('states the cut when the file exceeds the row limit', () => {
    const rows = Array.from({ length: MAXIMUM_IMPORT_ROWS + 3 }, (_, i) => ({ address: `bc1qexample${String(i).padStart(6, '0')}` }));
    const result = importJson(JSON.stringify(rows));
    expect(result.entries).toHaveLength(MAXIMUM_IMPORT_ROWS);
    expect(result.rejections.some((rejection) => rejection.reason.includes('limit'))).toBe(true);
  });

  it('says so for a file that is not JSON', () => {
    expect(importJson('{oops').rejections[0].reason).toContain('not valid JSON');
  });

  it('says so for a file with no list in it', () => {
    expect(importJson('"just a string"').rejections[0].reason).toContain('no list');
  });
});

describe('splitCsvRows', () => {
  it('keeps commas and quotes inside a quoted field', () => {
    expect(splitCsvRows('a,"Cold, ""deep"" storage",b')).toEqual([['a', 'Cold, "deep" storage', 'b']]);
  });
});

describe('isSecretLike', () => {
  it('guards the same shapes the command center guards', () => {
    expect(isSecretLike('xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi')).toBe(true);
    expect(isSecretLike('bc1qexample000000000000')).toBe(false);
  });
});
