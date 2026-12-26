import { L2BridgeSystem, L2Challenge } from '../universe.types';

/** Bridge facts in the words of somebody who is about to hand over coins. */
const of = (count: number, word = ' of '): string => Number.isSafeInteger(count) && count > 0 ? word + count : '';

export function whoYouTrust(system: L2BridgeSystem): string {
  switch (system.trustModel) {
    case '1-of-n': return `One honest helper${of(system.operatorCount, ' out of ')} is enough`;
    case 'multisig-federated': return `A group${of(system.operatorCount)} holds the keys together`;
    case 'committee-attested': return `A committee${of(system.operatorCount)} decides what is true`;
    default: return 'Not known';
  }
}
const STATES: Record<string, { says: string; tone: 'good' | 'wait' | 'bad' }> = {
  live: { says: 'Open', tone: 'good' }, testing: { says: 'Only a test', tone: 'wait' }, halted: { says: 'Stopped', tone: 'bad' },
};
export const bridgeState = (state: string): { says: string; tone: 'good' | 'wait' | 'bad' } => STATES[state] ?? { says: 'Not known', tone: 'wait' };

/** Blocks as time, at ten minutes each. */
export function about(blocks: number): string {
  if (!Number.isSafeInteger(blocks) || blocks < 1) { return 'Not known'; }
  const hours = blocks / 6;
  if (hours < 1.5) { return `About ${blocks * 10} minutes`; }
  return hours < 48 ? `About ${Math.round(hours)} hours` : `About ${Math.round(hours / 24)} days`;
}
const DISPUTES: Record<string, string> = {
  pending_response: 'Waiting for an answer', disproved: 'The claim was false', confirmed_honest: 'The claim was true', slashed: 'The claim was false and cost its maker money',
};
export const disputeSays = (dispute: L2Challenge): string => DISPUTES[dispute.status] ?? 'Not known';
