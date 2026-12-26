import { BlockTemplateComparison, CandidateTemplate, ObserverNode } from '../universe.types';
import { templateWeight, validTemplateContext } from '../intelligence-platform/mining-template-observation';
import { formatAtomicAmount } from '../universe-evidence';

const MAX_WEIGHT = 4_000_000;

/** True only when every template belongs to the selected network and to the block it is said to follow. */
export function templatesFit(templates: BlockTemplateComparison | null | undefined, network: string): templates is BlockTemplateComparison {
  return templates?.network === network && Array.isArray(templates.candidateTemplates) && !templates.candidateTemplates.some(t =>
    t.configuredNetwork != null && t.configuredNetwork !== network
    || t.observationContext != null && (!validTemplateContext(t.observationContext, network)
      || t.observationContext.checkpoint.block_hash !== t.prevBlockHash
      || t.observationContext.checkpoint.height + 1 !== templates.blockHeight
      || t.observationContext.provenance !== (t.sourceType === 'core_gbt' ? 'bitcoin-core-gbt' : 'backend-mempool-projection'))
    || t.weightBasis != null && (t.weightBasis !== (t.sourceType === 'core_gbt' ? 'core-transaction-weights' : 'vsize-derived-estimate')
      || templateWeight(t.totalWeight, t.estimatedWeight, t.weightBasis) === 'Not reported'));
}

export interface NextBlock {
  readonly full: number | null;
  readonly guess: boolean;
  readonly payments: number;
  /** How many payments wait in all, only when that is known and fits. */
  readonly waiting: number | null;
  readonly fees: string | null;
}
export function nextBlock(t: CandidateTemplate, waiting: number | null): NextBlock {
  const weight = t.totalWeight ?? t.estimatedWeight ?? null;
  return {
    full: weight !== null && weight >= 0 && weight <= MAX_WEIGHT ? Math.round(weight / MAX_WEIGHT * 1000) / 10 : null,
    guess: t.sourceType !== 'core_gbt', payments: t.txCount,
    waiting: waiting !== null && waiting >= t.txCount ? waiting : null,
    fees: formatAtomicAmount(t.totalFeesSats, 8) || null,
  };
}
export const nodeSays = (status: ObserverNode['status']): string => ({ online: 'Working', syncing: 'Catching up', degraded: 'Has a problem' } as const)[status] ?? 'Not known';
/** "/Satoshi:29.0.0/" is Bitcoin Core 29.0.0. */
export const programName = (version: string): string => /^\/Satoshi:[^/]+\/$/.test(version) ? 'Bitcoin Core ' + version.slice(9, -1) : version;
