import { describe, expect, it } from 'vitest';
import { about, bridgeState, disputeSays, whoYouTrust } from './bridge-look';

describe('Bridges in plain words', () => {
  it('names who holds the coins and never guesses', () => {
    const who = (trustModel: any, operatorCount = 5) => whoYouTrust({ trustModel, operatorCount } as any);
    expect(who('1-of-n')).toBe('One honest helper out of 5 is enough');
    expect(who('multisig-federated')).toBe('A group of 5 holds the keys together');
    expect(who('multisig-federated', NaN)).toBe('A group holds the keys together');
    expect(who('new-model')).toBe('Not known');
  });
  it('turns blocks into time', () => {
    expect([about(6), about(144), about(1008), about(0), about(NaN)]).toEqual(['About 60 minutes', 'About 24 hours', 'About 7 days', 'Not known', 'Not known']);
  });
  it('never calls an unknown state open', () => {
    expect([bridgeState('live').says, bridgeState('halted').tone, bridgeState('odd').says, bridgeState('odd').tone]).toEqual(['Open', 'bad', 'Not known', 'wait']);
    expect(disputeSays({ status: 'odd' } as any)).toBe('Not known');
  });
});
