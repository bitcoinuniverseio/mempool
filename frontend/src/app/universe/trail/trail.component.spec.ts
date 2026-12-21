import { describe, expect, it } from 'vitest';
import { trailShort } from './trail.component';

describe('trailShort', () => {
  it('keeps short ids whole and trims long ones to both ends', () => {
    expect(trailShort('840000')).toBe('840000');
    expect(trailShort('')).toBe('');
    expect(trailShort(null)).toBe('');
    const txid = 'a'.repeat(30) + 'b'.repeat(34);
    expect(trailShort(txid)).toBe('aaaaaa…bbbbbb');
    expect(trailShort(txid, 4)).toBe('aaaa…bbbb');
  });
});
