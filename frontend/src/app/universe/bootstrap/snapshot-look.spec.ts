import { describe, expect, it } from 'vitest';
import { BOOTSTRAP_VERIFICATION_CHECKS } from './bootstrap.service';
import { CHECK_NAMES, gigabytes, phaseSays, snapshotSays } from './snapshot-look';

describe('snapshots in plain words', () => {
  it('calls a snapshot right only after a full check', () => {
    expect(snapshotSays('pinned_core')).toBe('Checked and right');
    for (const status of ['unverified', 'pending', 'verifying', 'unavailable', 'invalid', 'new', undefined]) { expect(snapshotSays(status)).not.toContain('right'); }
  });
  it('names every check and knows no size it was not told', () => {
    for (const name of BOOTSTRAP_VERIFICATION_CHECKS) { expect(CHECK_NAMES[name]).toBeTruthy(); }
    expect([gigabytes(11811160064), gigabytes(null), phaseSays('unheard')]).toEqual(['11.0 GB', 'Size not known', 'Not known']);
  });
});
