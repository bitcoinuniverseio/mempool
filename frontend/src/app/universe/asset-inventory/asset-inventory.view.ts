import { AssetDestination, assetDestination } from '@app/universe/asset-name/asset-destination';
import {
  PresentedQuantity,
  groupIntegerDigits,
  presentQuantity,
  shortenAssetId,
} from '@app/universe/asset-summary/asset-summary.presentation';
import {
  AssetInventory,
  InventoryAsset,
  InventoryBalance,
  InventoryCheckpoint,
  InventoryClassification,
  InventoryCoverage,
  InventoryCoverageState,
  InventoryEvent,
  InventoryPlacement,
  InventoryScopeKind,
  InventorySide,
} from './asset-inventory.types';

/**
 * The display model for one asset inventory, built once per merged response.
 *
 * Sections follow the data: a protocol, then each subprotocol the producer
 * grouped under it. Rows reference the deduplicated asset list, so an
 * inscription classified by Ordinals and by BRC-20 appears in both views but is
 * counted once in the distinct total, and its quantity is computed once from
 * its own placements. Quantities stay strings and are summed with BigInt only
 * within one asset and one side.
 */

/** Fallback display names, used only when the registry has no entry. */
const PROTOCOL_NAMES: Readonly<Record<string, string>> = {
  ordinals: 'Ordinals',
  rare_sats: 'Rare sats',
  names: 'Names',
  bitmap: 'Bitmap',
  brc20: 'BRC-20',
  tap: 'TAP',
  dmt: 'DMT',
  unat: 'UNAT',
  dust20: 'DUST-20',
  block20: 'BLOCK-20',
  runes: 'Runes',
  alkanes: 'Alkanes',
  src20: 'SRC-20',
};

export interface CoverageRow {
  readonly protocolId: string;
  readonly name: string;
  readonly state: InventoryCoverageState;
  readonly stateLabel: string;
  readonly reasons: readonly string[];
  readonly sourceId: string | null;
  readonly checkpoint: InventoryCheckpoint | null;
  /** What the inventory may claim for this protocol, never a bare zero. */
  readonly findingLabel: string;
  readonly retryable: boolean;
}

export interface ClassificationRow {
  readonly id: string;
  readonly protocolId: string;
  readonly protocolName: string;
  readonly subprotocolId: string | null;
  readonly label: string | null;
  readonly relation: string | null;
  readonly amount: PresentedQuantity | null;
  readonly unit: string | null;
}

export interface PlacementRow {
  readonly id: string;
  readonly side: InventorySide;
  readonly sideLabel: string;
  readonly txid: string;
  readonly index: number | null;
  readonly outpoint: string | null;
  readonly amount: PresentedQuantity;
  readonly offsetAtomic: string | null;
}

export interface BalanceRow {
  readonly overall: PresentedQuantity;
  readonly available: PresentedQuantity | null;
  readonly reserved: PresentedQuantity | null;
  readonly outpoints: readonly string[];
}

export interface SideTotals {
  readonly input: PresentedQuantity | null;
  readonly output: PresentedQuantity | null;
  readonly fee: PresentedQuantity | null;
}

export interface AssetRow {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly nativeId: string;
  readonly kind: string;
  readonly kindLabel: string;
  readonly unit: string;
  readonly decimals: number | null;
  readonly destination: AssetDestination | null;
  readonly sat: InventoryAsset['sat'];
  readonly inscription: InventoryAsset['inscription'];
  readonly classifications: readonly ClassificationRow[];
  /** Classifications that place this asset in the section it is shown under. */
  readonly facets: readonly ClassificationRow[];
  readonly placements: readonly PlacementRow[];
  readonly totals: SideTotals | null;
  readonly balance: BalanceRow | null;
  /** The kind label only when the title does not already say it. */
  readonly showKind: boolean;
  /**
   * Shown in full only under its own protocol; under any other protocol that
   * classifies it, it is a one-line reference to that card.
   */
  readonly compact: boolean;
}

export interface EventRow {
  readonly id: string;
  readonly operation: string;
  readonly operationLabel: string;
  readonly accepted: boolean;
  /** "Applied" for accepted events, "Observation" for retained rejections. */
  readonly statusLabel: string;
  readonly blockEffect: boolean;
  readonly assetTitle: string;
  readonly amount: PresentedQuantity | null;
  readonly unit: string;
  readonly txid: string | null;
  readonly reason: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly sourceId: string;
}

export interface SubgroupSection {
  readonly id: string;
  readonly subprotocolId: string | null;
  readonly label: string;
  readonly assets: readonly AssetRow[];
  readonly accepted: readonly EventRow[];
  readonly observations: readonly EventRow[];
}

export interface ProtocolSection {
  readonly id: string;
  readonly protocolId: string;
  readonly name: string;
  readonly coverage: CoverageRow | null;
  readonly subgroups: readonly SubgroupSection[];
  /** Distinct assets across this protocol's subgroups. */
  readonly assetCount: number;
  readonly eventCount: number;
  /** "1 asset, 3 events", without zero parts. */
  readonly countLabel: string;
}

export interface InventoryViewModel {
  readonly kind: InventoryScopeKind;
  readonly sections: readonly ProtocolSection[];
  /** Distinct underlying assets, each counted once whatever its classifications. */
  readonly distinctAssets: number;
  readonly complete: boolean;
  readonly coverage: readonly CoverageRow[];
  readonly checkpoints: readonly InventoryCheckpoint[];
  readonly retryable: boolean;
  readonly headline: string;
  /** One line for the coverage table's summary: everything proven, or how many could not. */
  readonly coverageSummary: string;
  readonly loadedItems: number | null;
  readonly totalItems: number | null;
}

export function protocolName(protocolId: string, names?: ReadonlyMap<string, string>): string {
  return names?.get(protocolId) || PROTOCOL_NAMES[protocolId] || protocolId;
}

export function coverageStateLabel(state: InventoryCoverageState): string {
  switch (state) {
    case 'complete': return $localize`:@@universe.inventory.cov.complete:Complete`;
    case 'partial': return $localize`:@@universe.inventory.cov.partial:Partial`;
    case 'unavailable': return $localize`:@@universe.inventory.cov.unavailable:Source unavailable`;
    case 'unconfigured': return $localize`:@@universe.inventory.cov.unconfigured:No source configured`;
    case 'stale': return $localize`:@@universe.inventory.cov.stale:Source behind the chain`;
    case 'not-indexed': return $localize`:@@universe.inventory.cov.not-indexed:Not indexed yet`;
  }
}

const REASON_LABELS: Readonly<Record<string, string>> = {
  'no-reader': 'No source reads this protocol on this deployment.',
  'more-pages': 'More pages remain to be read.',
  'ord-unavailable': 'The Ord source did not answer.',
  'ord-not-indexed': 'Ord has not indexed some outputs yet.',
  'ord-address-unavailable': 'The address output list could not be read.',
  'address-outputs-unavailable': 'The address output list could not be read.',
  'rare-sat-scan-limit': 'More notable sats exist than one scan lists.',
  'sat-index-disabled': 'The sat index is not enabled.',
  'holdings-truncated': 'The ledger returned more holdings than one read covers.',
  'snapshot-changed': 'The source moved while it was being read.',
  'wrong-network': 'The source answered for another network.',
  pending: 'The transaction is unconfirmed, so this can change.',
  'ord-behind-transaction': 'Ord has not reached this transaction\'s block yet.',
  'ord-behind-block': 'Ord has not reached this block yet.',
  budget: 'The read stopped at its time or step limit before tracing every output.',
  'base-unavailable': 'Some transactions could not be read from the Bitcoin node.',
  'block-not-in-active-chain': 'This block is no longer in the active chain.',
  'block-hash-mismatch': 'The source holds a different block at this height.',
  'history-incomplete': 'The source does not keep this protocol\'s full history.',
  'history-not-retained': 'The source does not keep history this old.',
  'before-history-start': 'This is earlier than the source\'s history.',
  'authority-behind-transaction': 'The source has not reached this transaction\'s block yet.',
  'authority-behind-inscription': 'The source has not reached this inscription yet.',
  'block-events-truncated': 'The block has more protocol events than one read covers.',
  'lost-sats': 'Some sats were lost to an output Ord cannot place.',
  'unknown-input-value': 'An input value could not be read.',
  'inscription-index-disabled': 'The inscription index is not enabled.',
  'not-ready': 'The source is still catching up.',
  'not-indexed': 'The source has not indexed this yet.',
  unavailable: 'The source did not answer.',
  unconfigured: 'No source is configured for this protocol.',
  'not-supported': 'The source does not support this read.',
  malformed: 'The source answered out of contract.',
};

const EVENT_REASON_LABELS: Readonly<Record<string, string>> = {
  'fee-output-unsupported-output-or-split-unit': 'Lost to the fee, an unsupported output or a split unit.',
  fee: 'Spent as fee.',
  'unsupported-output': 'Sent to an output that cannot hold it.',
  'split-unit': 'A unit was split across outputs.',
};

/** Event reasons from the protocol sources, in plain words; unknown ones are spelled out. */
export function eventReasonLabel(reason: string): string {
  const known = EVENT_REASON_LABELS[reason];
  if (known) {return known;}
  const words = reason.replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) + '.' : reason;
}

export function coverageReasonLabel(reason: string): string {
  return REASON_LABELS[reason] ?? reason;
}

const RETRYABLE: ReadonlySet<InventoryCoverageState> = new Set<InventoryCoverageState>([
  'partial', 'unavailable', 'stale', 'not-indexed',
]);

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'inscription': return $localize`:@@universe.inventory.kind.inscription:Inscription`;
    case 'sat': return $localize`:@@universe.inventory.kind.sat:Sat`;
    case 'fungible': return $localize`:@@universe.inventory.kind.fungible:Token`;
    case 'name': return $localize`:@@universe.inventory.kind.name:Name`;
    case 'namespace': return $localize`:@@universe.inventory.kind.namespace:Namespace`;
    case 'district': return $localize`:@@universe.inventory.kind.district:District`;
    case 'parcel': return $localize`:@@universe.inventory.kind.parcel:Parcel`;
    case 'colored-sats': return $localize`:@@universe.inventory.kind.colored-sats:Colored sats`;
    case 'protocol-event': return $localize`:@@universe.inventory.kind.event:Protocol event`;
    default: return kind;
  }
}

export function operationLabel(operation: string): string {
  switch (operation) {
    case 'deploy': return $localize`:@@universe.inventory.op.deploy:Deploy`;
    case 'mint': return $localize`:@@universe.inventory.op.mint:Mint`;
    case 'inscribe-transfer': return $localize`:@@universe.inventory.op.inscribe-transfer:Inscribe transfer`;
    case 'transfer': return $localize`:@@universe.inventory.op.transfer:Transfer`;
    case 'send': return $localize`:@@universe.inventory.op.send:Send`;
    case 'burn': return $localize`:@@universe.inventory.op.burn:Burn`;
    case 'reward': return $localize`:@@universe.inventory.op.reward:Reward`;
    case 'register': return $localize`:@@universe.inventory.op.register:Register`;
    case 'claim': return $localize`:@@universe.inventory.op.claim:Claim`;
    case 'lock': return $localize`:@@universe.inventory.op.lock:Lock`;
    case 'unlock': return $localize`:@@universe.inventory.op.unlock:Unlock`;
    case 'refund': return $localize`:@@universe.inventory.op.refund:Refund`;
    case 'fee': return $localize`:@@universe.inventory.op.fee:Fee`;
    case 'invalid': return $localize`:@@universe.inventory.op.invalid:Invalid operation`;
    default: return operation;
  }
}

export function sideLabel(side: InventorySide): string {
  switch (side) {
    case 'input': return $localize`:@@universe.inventory.side.input:Input`;
    case 'output': return $localize`:@@universe.inventory.side.output:Output`;
    case 'fee': return $localize`:@@universe.inventory.side.fee:Fee`;
  }
}

/** Exact text for a presented quantity with its unit, never rounded. */
export function quantityText(quantity: PresentedQuantity | null, unit: string | null): string {
  if (!quantity || quantity.kind === 'unknown') {return '';}
  const digits = groupIntegerDigits(quantity.exact);
  if (quantity.kind === 'raw') {
    return $localize`:@@universe.inventory.smallest-units:${digits}:quantity: smallest units`;
  }
  return unit ? digits + ' ' + unit : digits;
}

function assetTitle(asset: InventoryAsset): string {
  if (asset.displayName) {return asset.displayName;}
  if (asset.ticker) {return asset.ticker;}
  if (asset.inscription) {
    return $localize`:@@universe.inventory.inscription-title:Inscription ${groupSigned(asset.inscription.numberAtomic)}:number:`;
  }
  if (asset.sat) {
    return $localize`:@@universe.inventory.sat-title:Sat ${groupIntegerDigits(asset.sat.satAtomic)}:number:`;
  }
  return shortenAssetId(asset.nativeId, 10);
}

function groupSigned(value: string): string {
  return value.startsWith('-') ? '-' + groupIntegerDigits(value.slice(1)) : groupIntegerDigits(value);
}

function destinationOf(asset: InventoryAsset, scope: AssetInventory['scope']): AssetDestination | null {
  return assetDestination({
    protocolId: asset.protocolId,
    assetId: asset.sat?.satAtomic ?? asset.nativeId,
    ticker: asset.ticker,
    assetKind: asset.sat ? 'sat' : asset.kind,
  }, scope.chain, scope.network);
}

function classificationRow(
  facet: InventoryClassification,
  index: number,
  assets: ReadonlyMap<string, InventoryAsset>,
  names: ReadonlyMap<string, string>,
): ClassificationRow {
  const referenced = facet.assetKey ? assets.get(facet.assetKey) : undefined;
  const decimals = facet.decimals ?? referenced?.decimals ?? null;
  return {
    id: [facet.protocolId, facet.subprotocolId ?? '', facet.assetKey ?? '', index].join('|'),
    protocolId: facet.protocolId,
    protocolName: protocolName(facet.protocolId, names),
    subprotocolId: facet.subprotocolId,
    label: facet.label ?? (referenced ? assetTitle(referenced) : null),
    relation: facet.relation,
    amount: facet.amountAtomic !== null ? presentQuantity(facet.amountAtomic, decimals) : null,
    unit: facet.unit ?? referenced?.unit ?? null,
  };
}

function sum(values: readonly string[]): string {
  let total = 0n;
  for (const value of values) {total += BigInt(value);}
  return total.toString();
}

function sideTotals(placements: readonly InventoryPlacement[], decimals: number | null): SideTotals {
  const of = (side: InventorySide): PresentedQuantity | null => {
    const amounts = placements.filter((placement) => placement.side === side).map((placement) => placement.amountAtomic);
    return amounts.length ? presentQuantity(sum(amounts), decimals) : null;
  };
  return { input: of('input'), output: of('output'), fee: of('fee') };
}

/** Available and reserved are worth reading only when some of the balance is held back. */
export function isSplit(balance: BalanceRow): boolean {
  return /[1-9]/.test(balance.reserved?.exact ?? '') || (balance.available !== null && balance.available.exact !== balance.overall.exact);
}

function balanceRow(balance: InventoryBalance, decimals: number | null): BalanceRow {
  return {
    overall: presentQuantity(balance.overallAtomic, decimals),
    available: balance.availableAtomic !== null ? presentQuantity(balance.availableAtomic, decimals) : null,
    reserved: balance.reservedAtomic !== null ? presentQuantity(balance.reservedAtomic, decimals) : null,
    outpoints: balance.outpoints,
  };
}

function eventRow(event: InventoryEvent, assets: ReadonlyMap<string, InventoryAsset>): EventRow {
  const asset = assets.get(event.assetKey);
  return {
    id: event.sourceId + '|' + event.eventId,
    operation: event.operation,
    operationLabel: operationLabel(event.operation),
    accepted: event.accepted,
    statusLabel: event.accepted
      ? $localize`:@@universe.inventory.event.applied:Applied`
      : $localize`:@@universe.inventory.event.observation:Observation, not applied`,
    blockEffect: event.blockEffect,
    assetTitle: asset ? assetTitle(asset) : event.assetKey,
    amount: event.amountAtomic !== null ? presentQuantity(event.amountAtomic, asset?.decimals ?? null) : null,
    unit: asset?.unit ?? '',
    txid: event.txid,
    reason: event.reason ? eventReasonLabel(event.reason) : null,
    from: event.fromAddress ?? event.fromOutpoint,
    to: event.toAddress ?? event.toOutpoint,
    sourceId: event.sourceId,
  };
}

function coverageRow(
  entry: InventoryCoverage,
  found: number,
  names: ReadonlyMap<string, string>,
  requiredBlockHeight?: number | null,
): CoverageRow {
  const checkpointHeight = entry.checkpoint && /^\d+$/.test(entry.checkpoint.heightAtomic)
    ? BigInt(entry.checkpoint.heightAtomic)
    : null;
  const behindBlock = typeof requiredBlockHeight === 'number'
    && Number.isFinite(requiredBlockHeight)
    && requiredBlockHeight > 0
    && checkpointHeight !== null
    && checkpointHeight < BigInt(Math.trunc(requiredBlockHeight));
  const effectiveState: InventoryCoverageState = behindBlock && entry.state === 'complete'
    ? 'stale'
    : entry.state;
  const reasons = behindBlock && !entry.reasons.includes('authority-behind-transaction') && !entry.reasons.includes('ord-behind-transaction')
    ? [...entry.reasons, 'authority-behind-transaction']
    : entry.reasons;
  let findingLabel: string;
  if (found > 0) {
    findingLabel = effectiveState === 'complete'
      ? $localize`:@@universe.inventory.found:${found}:count: found`
      : $localize`:@@universe.inventory.found-at-least:${found}:count: found so far`;
  } else if (effectiveState === 'complete') {
    findingLabel = $localize`:@@universe.inventory.none-proven:None, proven by the source`;
  } else {
    findingLabel = $localize`:@@universe.inventory.unknown:Unknown, not proven empty`;
  }
  return {
    protocolId: entry.protocolId,
    name: protocolName(entry.protocolId, names),
    state: effectiveState,
    stateLabel: coverageStateLabel(effectiveState),
    reasons: reasons.map(coverageReasonLabel),
    sourceId: entry.sourceId,
    checkpoint: entry.checkpoint,
    findingLabel,
    retryable: RETRYABLE.has(effectiveState),
  };
}

/** Assets that are one item: a count of them moving in and out adds nothing. */
const SINGLE_ITEM_KINDS: ReadonlySet<string> = new Set(['inscription', 'sat', 'name', 'namespace', 'district', 'parcel']);

function countLabel(assets: number, events: number): string {
  const parts: string[] = [];
  if (assets > 0) {
    parts.push(assets === 1
      ? $localize`:@@universe.inventory.count.asset:1 asset`
      : $localize`:@@universe.inventory.count.assets:${assets}:count: assets`);
  }
  if (events > 0) {
    parts.push(events === 1
      ? $localize`:@@universe.inventory.count.event:1 event`
      : $localize`:@@universe.inventory.count.events:${events}:count: events`);
  }
  return parts.join(', ');
}

function coverageSummary(rows: readonly CoverageRow[]): string {
  const total = rows.length;
  const proven = rows.filter((row) => row.state === 'complete').length;
  if (proven === total) {
    return $localize`:@@universe.inventory.coverage.all:All ${total}:count: protocols checked`;
  }
  return $localize`:@@universe.inventory.coverage.some:${proven}:proven: of ${total}:total: protocols checked`;
}

function domId(value: string): string {
  return 'inv-' + value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export function buildInventoryView(
  inventory: AssetInventory,
  names: ReadonlyMap<string, string> = new Map(),
  requiredBlockHeight: number | null = null,
): InventoryViewModel {
  const assets = new Map(inventory.assets.map((asset) => [asset.key, asset]));
  const placementsByAsset = new Map<string, InventoryPlacement[]>();
  for (const placement of inventory.placements) {
    const bucket = placementsByAsset.get(placement.assetKey) ?? [];
    bucket.push(placement);
    placementsByAsset.set(placement.assetKey, bucket);
  }
  const balances = new Map(inventory.balances.map((balance) => [balance.assetKey, balance]));

  const rows = new Map<string, Omit<AssetRow, 'facets' | 'compact'>>();
  const rowFor = (asset: InventoryAsset): Omit<AssetRow, 'facets' | 'compact'> => {
    let row = rows.get(asset.key);
    if (row) {return row;}
    const placements = placementsByAsset.get(asset.key) ?? [];
    const balance = balances.get(asset.key);
    const title = assetTitle(asset);
    const subtitle = asset.displayName || asset.ticker || asset.inscription || asset.sat ? shortenAssetId(asset.nativeId, 8) : '';
    const kindText = kindLabel(asset.kind);
    row = {
      key: asset.key,
      title,
      subtitle: subtitle === title ? '' : subtitle,
      nativeId: asset.nativeId,
      kind: asset.kind,
      kindLabel: kindText,
      showKind: !title.toLowerCase().startsWith(kindText.toLowerCase()),
      unit: asset.unit,
      decimals: asset.decimals,
      destination: destinationOf(asset, inventory.scope),
      sat: asset.sat,
      inscription: asset.inscription,
      classifications: asset.classifications.map((facet, index) => classificationRow(facet, index, assets, names)),
      placements: placements.map((placement): PlacementRow => ({
        id: [placement.txid, placement.side, placement.index ?? '', placement.offsetAtomic ?? ''].join('|'),
        side: placement.side,
        sideLabel: sideLabel(placement.side),
        txid: placement.txid,
        index: placement.index,
        outpoint: placement.outpoint,
        amount: presentQuantity(placement.amountAtomic, asset.decimals),
        offsetAtomic: placement.offsetAtomic,
      })),
      // One inscription, name or sat moving in and out says nothing a count adds;
      // where it sits shows the move.
      totals: inventory.scope.kind === 'transaction' && placements.length && !SINGLE_ITEM_KINDS.has(asset.kind)
        ? sideTotals(placements, asset.decimals) : null,
      balance: balance ? balanceRow(balance, asset.decimals) : null,
    };
    rows.set(asset.key, row);
    return row;
  };

  // Protocol order comes from the producer: its coverage roster first, then
  // any further protocol the groups or events name.
  const order: string[] = [];
  const note = (protocolId: string): void => {
    if (!order.includes(protocolId)) {order.push(protocolId);}
  };
  inventory.coverage.forEach((entry) => note(entry.protocolId));
  inventory.groups.forEach((group) => note(group.protocolId));
  inventory.events.forEach((event) => note(event.protocolId));

  const coverageByProtocol = new Map(inventory.coverage.map((entry) => [entry.protocolId, entry]));
  const listedByOwnProtocol = new Set<string>();
  for (const group of inventory.groups) {
    for (const key of group.assetKeys) {
      if (assets.get(key)?.protocolId === group.protocolId) {listedByOwnProtocol.add(key);}
    }
  }
  const sections: ProtocolSection[] = [];
  const foundByProtocol = new Map<string, number>();
  for (const protocolId of order) {
    const subIds: (string | null)[] = [];
    const noteSub = (id: string | null): void => {
      if (!subIds.includes(id)) {subIds.push(id);}
    };
    const groups = inventory.groups.filter((group) => group.protocolId === protocolId);
    groups.forEach((group) => noteSub(group.subprotocolId));
    const events = inventory.events.filter((event) => event.protocolId === protocolId);
    events.forEach((event) => noteSub(event.subprotocolId));
    // The protocol level first, then subprotocols in a stable order.
    subIds.sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)));

    const keys = new Set<string>();
    const subgroups: SubgroupSection[] = [];
    for (const subprotocolId of subIds) {
      const assetKeys = new Set<string>();
      for (const group of groups) {
        if (group.subprotocolId === subprotocolId) {group.assetKeys.forEach((key) => assetKeys.add(key));}
      }
      const assetRows: AssetRow[] = [];
      for (const key of assetKeys) {
        const asset = assets.get(key);
        if (!asset) {continue;}
        keys.add(key);
        const base = rowFor(asset);
        assetRows.push({
          ...base,
          facets: base.classifications.filter((facet) => facet.protocolId === protocolId
            && facet.subprotocolId === subprotocolId),
          compact: asset.protocolId !== protocolId && listedByOwnProtocol.has(key),
        });
      }
      const subEvents = events.filter((event) => event.subprotocolId === subprotocolId).map((event) => eventRow(event, assets));
      if (!assetRows.length && !subEvents.length) {continue;}
      subgroups.push({
        id: domId(protocolId + '-' + (subprotocolId ?? 'base')),
        subprotocolId,
        label: subprotocolId ?? protocolName(protocolId, names),
        assets: assetRows,
        accepted: subEvents.filter((event) => event.accepted),
        observations: subEvents.filter((event) => !event.accepted),
      });
    }
    foundByProtocol.set(protocolId, keys.size);
    const coverage = coverageByProtocol.get(protocolId);
    if (!subgroups.length) {continue;}
    sections.push({
      id: domId(protocolId),
      protocolId,
      name: protocolName(protocolId, names),
      coverage: coverage ? coverageRow(coverage, keys.size, names, inventory.scope.kind === 'transaction' ? requiredBlockHeight : null) : null,
      subgroups,
      assetCount: keys.size,
      eventCount: events.length,
      countLabel: countLabel(keys.size, events.length),
    });
  }

  const txBlockHeight = inventory.scope.kind === 'transaction' ? requiredBlockHeight : null;
  const coverage = inventory.coverage.map((entry) => coverageRow(entry, foundByProtocol.get(entry.protocolId) ?? 0, names, txBlockHeight));
  const complete = inventory.complete && coverage.every((row) => row.state === 'complete');
  const distinctAssets = inventory.assets.length;
  let headline: string;
  if (distinctAssets === 0) {
    headline = complete
      ? $localize`:@@universe.inventory.headline.none:No assets`
      : $localize`:@@universe.inventory.headline.none-unproven:No assets found yet`;
  } else {
    headline = distinctAssets === 1
      ? (complete
        ? $localize`:@@universe.inventory.headline.one:1 asset found`
        : $localize`:@@universe.inventory.headline.one-partial:1 asset found so far`)
      : (complete
        ? $localize`:@@universe.inventory.headline.complete:${distinctAssets}:count: assets found`
        : $localize`:@@universe.inventory.headline.partial:${distinctAssets}:count: assets found so far`);
  }
  return {
    kind: inventory.scope.kind,
    sections,
    distinctAssets,
    complete,
    coverage,
    checkpoints: inventory.checkpoints,
    retryable: coverage.some((row) => row.retryable),
    headline,
    coverageSummary: coverageSummary(coverage),
    loadedItems: inventory.page ? inventory.page.toIndex : null,
    totalItems: inventory.page ? inventory.page.totalItems : null,
  };
}
