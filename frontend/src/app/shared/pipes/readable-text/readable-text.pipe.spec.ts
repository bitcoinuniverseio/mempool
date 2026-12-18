import { describe, expect, it } from 'vitest';
import { readableText } from './readable-text.pipe';

describe('readableText', () => {
  it('keeps a pool tag and drops binary noise', () => {
    expect(readableText('\u0003.mm|\u0001{.=6 x# r8 j\u0002/F2Pool/\u0007s o')).toBe('/F2Pool/');
  });
  it('keeps a plain message whole', () => {
    expect(readableText('Hello from the chain')).toBe('Hello from the chain');
  });
  it('keeps protocol markers and drops the binary around them', () => {
    expect(readableText('CORE \\C6628 C3lW#(\u0416\u0001\u0002')).toBe('CORE');
    expect(readableText('RSKBLOCK:\u0001\u0002| \u0003{SUh: gt\u0004')).toBe('RSKBLOCK:');
  });
  it('returns nothing when no readable run is left', () => {
    expect(readableText('\u0001\u0002ab\u0003cd\u0004')).toBe('');
    expect(readableText('')).toBe('');
  });
});
