/**
 * Reads one protocol activity page the way a reader needs it.
 *
 * The authority's records keep each protocol's own field names, so the
 * reader's job is not to normalize the protocols into one shape: it is to
 * find, per record, the few keys every feed row really has (an identity, an
 * event kind, a transaction, a height) without inventing any of them. A
 * record whose keys this build does not know is rendered as itself, never
 * flattened into guessed columns.
 */

import {
  ExplorerProtocolActivityPage,
  ExplorerProtocolObjectsPage,
} from './universe.types';

export interface ProtocolActivityRow {
  /** Stable identity for tracking; null when the record carries none. */
  readonly id: string | null;
  /** The event kind exactly as the authority named it. */
  readonly kind: string | null;
  readonly txid: string | null;
  /** Block height as an exact decimal string, as issued. */
  readonly heightAtomic: string | null;
  /** How many keys the record carries that this reading did not name. */
  readonly unnamedFields: number;
  readonly record: Record<string, unknown>;
}

const IDENTITY_KEYS = ['eventId', 'event_id', 'id', 'assetId', 'asset_id'];
const KIND_KEYS = ['kind', 'type', 'eventType', 'event_type', 'action'];
const TXID_KEYS = ['txid', 'transactionId', 'transaction_id', 'anchor_txid', 'anchorTxid'];
const HEIGHT_KEYS = ['heightAtomic', 'height', 'blockHeight', 'block_height', 'blockHeightAtomic'];

function firstString(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.length > 0) {return value;}
    if (typeof value === 'number' && Number.isSafeInteger(value)) {return String(value);}
  }
  return null;
}

export function readActivityRows(
  records: readonly Record<string, unknown>[],
): ProtocolActivityRow[] {
  const mapped = records.map((record, index) => {
    const named = new Set([...IDENTITY_KEYS, ...KIND_KEYS, ...TXID_KEYS, ...HEIGHT_KEYS]);
    let unnamedFields = 0;
    for (const key of Object.keys(record)) {
      if (!named.has(key)) {unnamedFields += 1;}
    }
    const heightAtomic = firstString(record, HEIGHT_KEYS);
    const heightKey = heightAtomic && /^\d+$/.test(heightAtomic) ? BigInt(heightAtomic) : null;
    return {
      index,
      heightKey,
      row: {
        id: firstString(record, IDENTITY_KEYS),
        kind: firstString(record, KIND_KEYS),
        txid: firstString(record, TXID_KEYS),
        heightAtomic,
        unnamedFields,
        record,
      },
    };
  });
  mapped.sort((a, b) => {
    if (a.heightKey !== null && b.heightKey !== null && a.heightKey !== b.heightKey) {
      return a.heightKey > b.heightKey ? -1 : 1;
    }
    return a.index - b.index;
  });
  return mapped.map((entry) => entry.row);
}

/**
 * The one-line summary a protocol page leads with.
 *
 * A page that says zero rows means zero rows: it is only served when the
 * authority itself answered. Every other state says what is missing instead
 * of implying emptiness.
 */
export function activitySummary(
  page: ExplorerProtocolActivityPage,
): string {
  switch (page.state) {
    case 'served': {
      const events = page.events.length;
      const assets = page.assets.length;
      const invalidations = page.invalidations.length;
      const parts: string[] = [];
      if (events > 0) {parts.push(`${events} event${events === 1 ? '' : 's'}`);}
      if (assets > 0) {parts.push(`${assets} asset${assets === 1 ? '' : 's'}`);}
      if (invalidations > 0) {
        parts.push(`${invalidations} invalidation${invalidations === 1 ? '' : 's'}`);
      }
      if (parts.length === 0) {
        return 'No recent activity.';
      }
      return `Latest: ${parts.join(', ')}.`;
    }
    case 'unconfigured':
      return page.degradedReason
        ?? 'Activity is not available for this protocol yet.';
    case 'unavailable':
      return page.degradedReason
        ?? 'Activity is not available right now.';
    case 'unsupported':
      return page.degradedReason ?? 'This protocol has no activity feed this explorer reads yet.';
  }
}

const OBJECT_ID_KEYS = ['id', 'assetId', 'asset_id', 'objectKey', 'artifact_id', 'artifactId', 'worldId', 'circleId'];
const OBJECT_STATUS_KEYS = ['status', 'state', 'objectStatus'];

export interface ProtocolObjectRow {
  readonly id: string | null;
  readonly kind: string | null;
  /** How many keys the record carries that this reading did not name. */
  readonly unnamedFields: number;
  readonly record: Record<string, unknown>;
}

/**
 * Reads one page of a protocol's standing objects the way the activity
 * reader reads its feed: find the few keys every object really has, keep
 * the record itself, and never flatten a protocol's schema into guessed
 * columns.
 */
export function readObjectRows(
  records: readonly Record<string, unknown>[],
): ProtocolObjectRow[] {
  return records.map((record) => {
    const named = new Set([...OBJECT_ID_KEYS, ...OBJECT_STATUS_KEYS]);
    let unnamedFields = 0;
    for (const key of Object.keys(record)) {
      if (!named.has(key)) {unnamedFields += 1;}
    }
    return {
      id: firstString(record, OBJECT_ID_KEYS),
      kind: firstString(record, OBJECT_STATUS_KEYS),
      unnamedFields,
      record,
    };
  });
}

/**
 * The one-line summary for an objects page, on the same terms as the
 * activity summary: a zero-row page is a real answer, and every
 * unserved state says what is missing.
 */
export function objectsSummary(
  page: ExplorerProtocolObjectsPage,
  totalItems: number,
): string {
  if (page.state !== 'served' && page.degradedReason?.startsWith('The legacy Marketplace objects GET is quarantined')) {
    return 'A verified read-only collection is not available on this network.';
  }
  if (page.state === 'served' && page.ordexJournal) {
    const total = page.ordexJournal.totalVisible;
    return total === 1
      ? `${totalItems} of 1 order.`
      : `${totalItems} of ${total} orders.`;
  }
  switch (page.state) {
    case 'served':
      return totalItems === 1
        ? '1 item.'
        : `${totalItems} items.`;
    case 'unconfigured':
      return page.degradedReason
        ?? 'Items are not available for this protocol yet.';
    case 'unavailable':
      return page.degradedReason
        ?? 'Items are not available right now.';
    case 'unsupported':
      return page.degradedReason ?? 'This protocol has no objects route this explorer reads yet.';
  }
}
