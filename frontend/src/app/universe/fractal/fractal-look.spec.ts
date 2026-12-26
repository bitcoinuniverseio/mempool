import { describe, expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { fractalOff, fractalProfile } from './fractal-evidence';
import { minted, stateSays, tokens } from './fractal-look';

describe('Fractal tokens in plain words', () => {
  it('puts the decimals in place and never invents an amount', () => {
    expect([tokens('2100000000', 2), tokens('0', 2), tokens(null, 2), tokens('x', 2)]).toEqual(['21,000,000', '0', 'Unknown', 'Unknown']);
  });
  it('shows progress only when both numbers fit together', () => {
    expect([minted('500', '1000'), minted('1000', '1000'), minted('1', null), minted('2', '1'), minted('0', '0')]).toEqual([50, 100, null, null, null]);
  });
  it('says Unknown for a state it does not know', () => { expect([stateSays('minting'), stateSays(null), stateSays('odd')]).toEqual(['Can still be made', 'Unknown', 'Unknown']); });
  it('tells a source that was never set up from one that failed', () => {
    let thrown: unknown; try { fractalProfile(undefined); } catch (error) { thrown = error; }
    expect(fractalOff(thrown)).toBe(true);
    expect(fractalOff(new HttpErrorResponse({ status: 503, error: { stage: 'unavailable-fractal-node' } }))).toBe(true);
    let wrong: unknown; try { fractalProfile({ network: 'other' }); } catch (error) { wrong = error; }
    expect([fractalOff(wrong), fractalOff(new HttpErrorResponse({ status: 502 })), fractalOff(new Error('x'))]).toEqual([false, false, false]);
  });
});
