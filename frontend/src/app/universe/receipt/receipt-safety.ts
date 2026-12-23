import { OutpointSafetyState } from '@app/universe/universe.types';

/**
 * Whether the Explorer may say an output carries no assets.
 *
 * Off until the receipt service that rechecks every source is live. While it is
 * off nothing on the page says an output is clear, whatever an answer claims.
 * Assets that were actually found are still shown and still put on hold.
 */
export const OUTPUT_SAFETY_CHECK_AVAILABLE = false;

export const SAFETY_CHECK_UNAVAILABLE_TEXT =
  'The asset check is not available yet, so we can\'t say whether this is safe to spend.';

/** What has to be true before an output may be called clear. */
export interface ClearanceEvidence {
  /** The verdict exactly as it was sent, or null when none was. */
  readonly claimed: OutpointSafetyState | null;
  /** The answer itself says every source was checked. */
  readonly complete: boolean;
  readonly confirmed: boolean | null;
  /** Sources that did not answer, or null when the answer does not say. */
  readonly unresolvedCount: number | null;
  readonly attachmentCount: number;
}

/** A missing or contradicted claim is never read as clear. */
export function settleVerdict(
  evidence: ClearanceEvidence,
  checkAvailable: boolean = OUTPUT_SAFETY_CHECK_AVAILABLE,
): OutpointSafetyState {
  const { claimed, attachmentCount, confirmed } = evidence;
  if (claimed !== null && claimed !== 'SAFE_BTC_SPEND') {
    return claimed;
  }
  if (attachmentCount > 0) {
    return confirmed === true ? 'HOLD_CONFIRMED_ASSET' : 'UNVERIFIED_LAG_GAP';
  }
  const proven =
    claimed === 'SAFE_BTC_SPEND' &&
    evidence.complete &&
    confirmed === true &&
    evidence.unresolvedCount === 0;
  return proven && checkAvailable ? 'SAFE_BTC_SPEND' : 'UNVERIFIED_LAG_GAP';
}
