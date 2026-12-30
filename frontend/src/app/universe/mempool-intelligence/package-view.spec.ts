import { describe, expect, it } from 'vitest';
import type { PackageSimulation } from './mempool-intelligence.types';
import { plainReason, queueFor, verdictFor } from './package-view';

const tx = (allowed: boolean, rejectReason: string | null = null) => ({ txid: 'a', allowed, rejectReason });
const sim = (over: object = {}) => ({
  transactions: [tx(true)], accepted: true, replacement: null, cyclic: false,
  queuePosition: { vsizeAhead: 0, chunksAhead: 0, feerate: 5 }, ...over,
}) as unknown as PackageSimulation;
const replacement = (over: object = {}) => ({ evictedTxids: ['b'], shortfallSats: 0, requiredFeeSats: 900, incompleteReason: null, ...over });

describe('what our node would do with a payment', () => {
  it('says yes, and what it replaces', () => {
    expect(verdictFor(sim())).toEqual({ tone: 'yes', title: 'Our node would take it', detail: null });
    expect(verdictFor(sim({ replacement: replacement() })).detail).toBe('It replaces 1 waiting payment.');
  });
  it('says how much is missing for a replacement', () => {
    const v = verdictFor(sim({ accepted: false, replacement: replacement({ shortfallSats: 1240 }) }));
    expect(v.title).toBe('The fee is too low');
    expect(v.detail).toMatch(/^Add 1.?240 sat/);
  });
  it('explains the refusals people meet, and quotes the ones it does not know', () => {
    const refuse = (code: string) => verdictFor(sim({ accepted: false, transactions: [tx(false, code)] })).detail;
    expect(refuse('missing-inputs')).toContain('already spent');
    expect(refuse('min relay fee not met, 100 < 141')).toBe('The fee is too low.');
    expect(refuse('txn-already-in-mempool')).toContain('already waiting');
    expect(refuse('txn-already-known')).toContain('already in a block');
    expect(refuse('mandatory-script-verify-flag-failed (Signature must be zero)')).toContain('signature');
    expect(refuse('something-new')).toBe('It said: something-new');
    expect(plainReason(null)).toBeNull();
  });
  it('never turns an unknown or partial answer into a yes', () => {
    expect(verdictFor(sim({ replacement: replacement({ incompleteReason: 'fee missing' }) })).tone).toBe('unsure');
    expect(verdictFor(sim({ accepted: false })).tone).toBe('unsure');
    expect(verdictFor(sim({ accepted: false, transactions: [tx(true), tx(false, 'dust')] })).title).toBe('Our node would refuse 1 of 2');
    expect(verdictFor(sim({ accepted: false, cyclic: true })).tone).toBe('no');
  });
  it('draws the line only for a payment the node would take', () => {
    expect(queueFor(sim())?.label).toBe('In line for the next block');
    const far = queueFor(sim({ queuePosition: { vsizeAhead: 8_400_000, chunksAhead: 9, feerate: 1 } }));
    expect([far?.ahead, far?.drawn.length, far?.more, far?.label]).toEqual([8, 5, 3, 'About 8 blocks ahead of it']);
    expect(queueFor(sim({ accepted: false, transactions: [tx(false, 'dust')] }))).toBeNull();
    expect(queueFor(sim({ queuePosition: null }))).toBeNull();
  });
});
