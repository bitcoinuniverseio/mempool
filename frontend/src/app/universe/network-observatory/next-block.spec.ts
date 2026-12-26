import { describe, expect, it } from 'vitest';
import { nextBlock, nodeSays, programName, templatesFit } from './next-block';

const t: any = { sourceType: 'mempool_projection', txCount: 5493, totalWeight: null, estimatedWeight: 3991596, totalFeesSats: '946601' };
describe('The next block in plain words', () => {
  it('reads the live shape, where the weight is an estimate', () => {
    expect(nextBlock(t, 91302)).toEqual({ full: 99.8, guess: true, payments: 5493, waiting: 91302, fees: '0.00946601' });
  });
  it('leaves out what it does not know', () => {
    expect(nextBlock({ ...t, estimatedWeight: null, totalFeesSats: 'x' }, null)).toMatchObject({ full: null, waiting: null, fees: null });
    expect(nextBlock({ ...t, estimatedWeight: 4000001 }, 3)).toMatchObject({ full: null, waiting: null });
  });
  it('takes no answer for another network', () => {
    expect([templatesFit({ network: 'mainnet', candidateTemplates: [] } as any, 'signet'), templatesFit({ candidateTemplates: [] } as any, 'signet'), templatesFit(null, 'signet')]).toEqual([false, false, false]);
  });
  it('names programs and states', () => {
    expect([programName('/Satoshi:29.0.0/'), programName('btcd'), nodeSays('degraded'), nodeSays('odd' as any)]).toEqual(['Bitcoin Core 29.0.0', 'btcd', 'Has a problem', 'Not known']);
  });
});
