import { describe, expect, it } from 'vitest';
import { minted, stateSays, tokens } from './fractal-look';

describe('Fractal tokens in plain words', () => {
  it('puts the decimals in place and never invents an amount', () => {
    expect([tokens('2100000000', 2), tokens('0', 2), tokens(null, 2), tokens('x', 2)]).toEqual(['21,000,000', '0', 'Unknown', 'Unknown']);
  });
  it('shows progress only when both numbers fit together', () => {
    expect([minted('500', '1000'), minted('1000', '1000'), minted('1', null), minted('2', '1'), minted('0', '0')]).toEqual([50, 100, null, null, null]);
  });
  it('says Unknown for a state it does not know', () => { expect([stateSays('minting'), stateSays(null), stateSays('odd')]).toEqual(['Can still be made', 'Unknown', 'Unknown']); });
});
