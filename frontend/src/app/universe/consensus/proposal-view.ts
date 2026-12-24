import type { ConsensusProposal } from './consensus.service';

/** What each proposal lets people do, in one line. Unknown proposals keep the source's own summary. */
const PLAIN: Record<string, string> = {
  'bip-119': 'Lock coins so they can only go where you planned.',
  'bip-347': 'Join pieces of data inside a script.',
  'bip-443': 'Make rules and data travel along with the coins.',
};
const RULES: Record<ConsensusProposal['covenant_type'], string> = {
  non_recursive: 'Fixed steps',
  recursive: 'Can repeat',
  general: 'Flexible',
};
export const STAGES = ['Draft', 'Written', 'Live'];

/** The backend name may be bip-119 or bip-0119. */
export const proposalKey = (p: ConsensusProposal): string => p.proposal_id.replace(/^bip-0+/, 'bip-');
export const plainSummary = (p: ConsensusProposal): string => PLAIN[proposalKey(p)] ?? p.summary;
export const rulesLabel = (p: ConsensusProposal): string => RULES[p.covenant_type] ?? 'Unknown';

/**
 * How far along a proposal is. "complete" means the text is finished, not that
 * Bitcoin runs it, so nothing here ever reaches Live on that word alone.
 */
export const stageOf = (p: ConsensusProposal): number | null =>
  p.status === 'superseded' ? null : p.status === 'complete' ? 1 : 0;
