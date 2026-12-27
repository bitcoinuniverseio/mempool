/**
 * The words behind a chain's own verdict on itself.
 *
 * `/api/v1/<chain>/status` states `ready` and, when that is false, a list of
 * codes saying why. The codes are a machine contract, so they arrive as
 * `protocol-history-unavailable` and the like. Printing them is a field dump,
 * and dropping them leaves a verdict with no evidence behind it, which is the
 * one thing this product must never do.
 *
 * Two further distinctions the raw list does not make on its own:
 *
 * - A code on a source that is *ready* is not a fault. `tap_doge` reports
 *   `pending-protocol-coverage-unavailable` and `reorg-evidence-tail-only`
 *   while ready and complete: they are the stated edges of what that authority
 *   covers, not something broken. Shown under a failure heading they read as
 *   an outage that is not happening.
 * - A code this build has no sentence for is not the same as no code. It is
 *   shown, humanised, and marked as stated but not explained here, rather than
 *   silently dropped or given a meaning it may not have.
 */

export type ChainReasonKind =
  /** Something the explorer depends on is not answering, or is not current. */
  | 'fault'
  /** A stated edge of what a working source covers. */
  | 'limit'
  /** A code this build carries no sentence for. */
  | 'unstated';

export interface ChainReasonReading {
  readonly code: string;
  readonly text: string;
  readonly kind: ChainReasonKind;
}

interface ReasonCopy {
  readonly text: string;
  readonly kind: Exclude<ChainReasonKind, 'unstated'>;
}

/**
 * An allowlist, deliberately. A pattern over these codes would match a new one
 * it has never seen and assert a meaning for it, and the whole point of this
 * table is that an unrecognised code stays unrecognised.
 *
 * Each sentence says what did not happen, not what it implies. The overlay
 * derives these in `chain-capabilities.service.ts`; the wording here follows
 * that derivation rather than paraphrasing the code name.
 */
const REASON_COPY: Record<string, ReasonCopy> = {
  'authority-unconfigured': { text: $localize`:@@universe.reason.authority-unconfigured:Not set up here.`, kind: 'fault' },
  'authority-context-mismatch': { text: $localize`:@@universe.reason.authority-context-mismatch:The answer was for another network, so it is not used.`, kind: 'fault' },
  'source-refresh-failed': { text: $localize`:@@universe.reason.source-refresh-failed:Showing the last numbers we have.`, kind: 'fault' },
  'authority-observation-stale': { text: $localize`:@@universe.reason.authority-observation-stale:The last answer is too old to rely on.`, kind: 'fault' },
  'node-sync-unknown': { text: $localize`:@@universe.reason.node-sync-unknown:We do not know yet if the node is up to date.`, kind: 'fault' },
  'confirmed-history-coverage-unknown': { text: $localize`:@@universe.reason.confirmed-history-coverage-unknown:We do not know yet how far back the history goes.`, kind: 'fault' },
  'address-history-unverified': { text: $localize`:@@universe.reason.address-history-unverified:Address history has not been double-checked.`, kind: 'fault' },
  'mempool-collection-unverified': { text: $localize`:@@universe.reason.mempool-collection-unverified:Waiting transactions have not been double-checked.`, kind: 'fault' },
  'checkpoint-observation-stale': { text: $localize`:@@universe.reason.checkpoint-observation-stale:The last block it reported is too old to rely on.`, kind: 'fault' },
  'checkpoint-malformed': { text: $localize`:@@universe.reason.checkpoint-malformed:Its last block could not be read.`, kind: 'fault' },
  'checkpoint-ahead-of-reference': { text: $localize`:@@universe.reason.checkpoint-ahead-of-reference:It is ahead of our node. Still comparing.`, kind: 'fault' },
  'checkpoint-hash-mismatch': { text: $localize`:@@universe.reason.checkpoint-hash-mismatch:It has a different block at the same height.`, kind: 'fault' },
  'confirmed-history-checkpoint-unknown': { text: $localize`:@@universe.reason.confirmed-history-checkpoint-unknown:We do not know which block the history reaches.`, kind: 'fault' },
  'confirmed-history-stale': { text: $localize`:@@universe.reason.confirmed-history-stale:The history is not up to date.`, kind: 'fault' },
  'address-history-stale': { text: $localize`:@@universe.reason.address-history-stale:Address history is not up to date.`, kind: 'fault' },
  'mempool-collector-stale': { text: $localize`:@@universe.reason.mempool-collector-stale:Waiting transactions are not up to date.`, kind: 'fault' },
  'protocol-qualification-unknown': { text: $localize`:@@universe.reason.protocol-qualification-unknown:These asset results are not verified yet.`, kind: 'fault' },
  'protocol-unqualified': { text: $localize`:@@universe.reason.protocol-unqualified:These asset results are not verified.`, kind: 'fault' },
  'confirmed-scan-incomplete': { text: $localize`:@@universe.reason.confirmed-scan-incomplete:Still reading older blocks.`, kind: 'fault' },
  'base-chain-authority-unavailable': {
    text: $localize`:@@universe.reason.base-chain-authority-unavailable:Our node did not answer.`,
    kind: 'fault',
  },
  'confirmed-history-authority-unavailable': {
    text: $localize`:@@universe.reason.confirmed-history-authority-unavailable:Older history cannot be read right now.`,
    kind: 'fault',
  },
  'mempool-collector-unavailable': {
    text: $localize`:@@universe.reason.mempool-collector-unavailable:Waiting transactions cannot be read right now.`,
    kind: 'fault',
  },
  'mempool-collector-degraded': {
    text: $localize`:@@universe.reason.mempool-collector-degraded:Some waiting transactions may be missing.`,
    kind: 'fault',
  },
  'mempool-collector-recent-failure': {
    text: $localize`:@@universe.reason.mempool-collector-recent-failure:The newest waiting transactions may be missing.`,
    kind: 'fault',
  },
  'mempool-coverage-partial': {
    text: $localize`:@@universe.reason.mempool-coverage-partial:Shows some of the waiting transactions, not all.`,
    kind: 'fault',
  },
  'node-initial-block-download': {
    text: $localize`:@@universe.reason.node-initial-block-download:Our node is still downloading older blocks.`,
    kind: 'fault',
  },
  'protocol-history-unavailable': {
    text: $localize`:@@universe.reason.protocol-history-unavailable:Some asset history cannot be read right now.`,
    kind: 'fault',
  },
  'protocol-history-partial': {
    text: $localize`:@@universe.reason.protocol-history-partial:Asset history does not cover every block yet.`,
    kind: 'fault',
  },
  'protocol-authority-unavailable': {
    text: $localize`:@@universe.reason.protocol-authority-unavailable:This asset data cannot be read right now.`,
    kind: 'fault',
  },
  'protocol-authority-stale': {
    text: $localize`:@@universe.reason.protocol-authority-stale:Asset data is a few blocks behind.`,
    kind: 'fault',
  },
  'authority-capability-disabled': {
    text: $localize`:@@universe.reason.authority-capability-disabled:This protocol is not switched on here.`,
    kind: 'fault',
  },
  'pending-protocol-coverage-unavailable': {
    text: $localize`:@@universe.reason.pending-protocol-coverage-unavailable:Shows confirmed blocks only.`,
    kind: 'limit',
  },
  'reorg-evidence-tail-only': {
    text: $localize`:@@universe.reason.reorg-evidence-tail-only:Replaced blocks are kept for recent blocks only.`,
    kind: 'limit',
  },
  'pending-protocol-coverage-partial': {
    text: $localize`:@@universe.reason.pending-protocol-coverage-partial:Shows some waiting transactions. One that is missing may still exist.`,
    kind: 'limit',
  },
  'pending-protocol-coverage-unknown': {
    text: $localize`:@@universe.reason.pending-protocol-coverage-unknown:It is not known if waiting transactions are included.`,
    kind: 'limit',
  },
  'reorg-evidence-unknown': {
    text: $localize`:@@universe.reason.reorg-evidence-unknown:It is not known if replaced blocks are kept.`,
    kind: 'limit',
  },
  'protocol-qualification-pending': {
    text: $localize`:@@universe.reason.protocol-qualification-pending:These asset results are not verified yet.`,
    kind: 'fault',
  },
  'confirmed-history-partial': {
    text: $localize`:@@universe.reason.confirmed-history-partial:The history does not cover every block yet.`,
    kind: 'fault',
  },
  'address-history-partial': {
    text: $localize`:@@universe.reason.address-history-partial:Address history does not cover every block yet.`,
    kind: 'fault',
  },
  'confirmed-history-unconfigured': {
    text: $localize`:@@universe.reason.confirmed-history-unconfigured:Older history is not offered for this chain.`,
    kind: 'fault',
  },
  'confirmed-reads-unverified': { text: $localize`:@@universe.reason.confirmed-reads-unverified:Blocks and transactions have not been double-checked.`, kind: 'fault' },
  'address-reads-unverified': { text: $localize`:@@universe.reason.address-reads-unverified:Addresses have not been double-checked.`, kind: 'fault' },
  'confirmed-reads-stale': { text: $localize`:@@universe.reason.confirmed-reads-stale:The last check of blocks and transactions is too old.`, kind: 'fault' },
  'address-reads-stale': { text: $localize`:@@universe.reason.address-reads-stale:The last check of addresses is too old.`, kind: 'fault' },
  'confirmed-read-failed': { text: $localize`:@@universe.reason.confirmed-read-failed:The last block or transaction could not be read.`, kind: 'fault' },
  'address-read-failed': { text: $localize`:@@universe.reason.address-read-failed:The last address could not be read.`, kind: 'fault' },
  'address-history-authority-unavailable': { text: $localize`:@@universe.reason.address-history-authority-unavailable:Address history cannot be read right now.`, kind: 'fault' },
  'address-history-checkpoint-unknown': { text: $localize`:@@universe.reason.address-history-checkpoint-unknown:We do not know which block address history reaches.`, kind: 'fault' },
  'address-history-unconfigured': { text: $localize`:@@universe.reason.address-history-unconfigured:Address history is not offered for this chain.`, kind: 'fault' },
  'mempool-collector-unconfigured': { text: $localize`:@@universe.reason.mempool-collector-unconfigured:Waiting transactions are not offered for this chain.`, kind: 'fault' },
  'bucket-service-unconfigured': { text: $localize`:@@universe.reason.bucket-service-unconfigured:The next blocks are not offered for this chain.`, kind: 'fault' },
  'pending-set-retained': { text: $localize`:@@universe.reason.pending-set-retained:Showing the last waiting transactions we have.`, kind: 'fault' },
  'protocol-roster-empty': { text: $localize`:@@universe.reason.protocol-roster-empty:No assets are offered for this chain.`, kind: 'fault' },
  'protocol-authority-unconfigured': { text: $localize`:@@universe.reason.protocol-authority-unconfigured:This protocol is not set up here.`, kind: 'fault' },
  'health-contract-invalid': { text: $localize`:@@universe.reason.health-contract-invalid:The status could not be checked, so it is not used.`, kind: 'fault' },
  'health-contract-absent': { text: $localize`:@@universe.reason.health-contract-absent:There is no separate status check.`, kind: 'fault' },
  'evidence-absent': { text: $localize`:@@universe.reason.evidence-absent:Nothing has been reported yet.`, kind: 'fault' },
  'status-unavailable': { text: $localize`:@@universe.reason.status-unavailable:The status could not be read.`, kind: 'fault' },
};

/**
 * Codes that carry a variable part after a fixed prefix. The prefix names the
 * event, the suffix is the sanitized failure class the overlay recorded.
 */
const PREFIXED_COPY: readonly { prefix: string; text: (detail: string) => string; kind: Exclude<ChainReasonKind, 'unstated'> }[] = [
  { prefix: 'latest-refresh-failed:', text: detail => `The latest refresh failed: ${readableCode(detail).toLowerCase()}.`, kind: 'fault' },
  { prefix: 'bucket-view-', text: detail => `The pending buckets could not be read: ${readableCode(detail).toLowerCase()}.`, kind: 'fault' },
];

/**
 * A code with no sentence here, made readable without being interpreted. The
 * words are the code's own: `protocol-authority-stale` becomes "Protocol
 * authority stale" and nothing is added to it.
 */
function readableCode(code: string): string {
  const words = code.replace(/[_-]+/g, ' ').trim();
  if (!words) {
    return code;
  }
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One code, read. An unknown code keeps its own words rather than borrowing any. */
export function describeChainReason(code: string): ChainReasonReading {
  const copy = REASON_COPY[code];
  if (copy) {
    return { code, text: copy.text, kind: copy.kind };
  }
  const prefixed = PREFIXED_COPY.find(entry => code.startsWith(entry.prefix) && code.length > entry.prefix.length);
  if (prefixed) {
    return { code, text: prefixed.text(code.slice(prefixed.prefix.length)), kind: prefixed.kind };
  }
  // An aggregate row attributes each reason to the protocol it belongs to
  // as `<protocolId>:<code>`; the sentence is the code's, named for the
  // protocol, so the aggregate never hides which member is at fault.
  const separator = code.indexOf(':');
  if (separator > 0 && /^[a-z0-9_]+$/.test(code.slice(0, separator))) {
    const inner = describeChainReason(code.slice(separator + 1));
    return { code, text: `${readableCode(code.slice(0, separator))}: ${inner.text}`, kind: inner.kind };
  }
  return { code, text: readableCode(code), kind: 'unstated' };
}

export function describeChainReasons(codes: readonly string[]): readonly ChainReasonReading[] {
  return codes.map(describeChainReason);
}
