/**
 * Collection membership, typed attributes/traits, honest rarity gating,
 * and local metadata change receipts for Ordinals and all other protocols.
 *
 * Rules:
 * - Never silently coerce missing protocol to Ordinals or missing counts to 0.
 * - Preserve typed 0, false, null, empty string, Unicode, lists, and repeated
 *   attributes verbatim without merging or dropping duplicates.
 * - Never publish rarity ranks unless population coverage is proved complete.
 * - Sanitize hostile metadata strings and URLs before rendering.
 */

export type AttributeScalar = string | number | boolean | null;
export type AttributeRawValue = AttributeScalar | readonly AttributeRawValue[];

export interface CollectionAttribute {
  readonly traitType: string;
  readonly normalizedType: string;
  readonly value: AttributeRawValue;
  /** Exact display string preserving 0, false, null, empty strings, and Unicode. */
  readonly displayValue: string;
  /** Stable key distinguishing types (e.g. number 0 vs string "0", boolean false vs "false", null vs ""). */
  readonly typedKey: string;
  readonly ordinalIndex: number;
}

export interface CollectionHealth {
  readonly collectionId: string;
  readonly status: 'ready' | 'partial' | 'pending' | 'unavailable' | string;
  readonly generationId: string | null;
  readonly supply: number | null;
  readonly catalogSupply: number | null;
  readonly metadataCoverage: number | null;
  readonly traitCoverage: number | null;
  readonly processedCount: number | null;
  readonly missingCount: number | null;
  readonly excludedCount: number | null;
  readonly disputedCount: number | null;
  readonly inventoryRevision: string | null;
  readonly observedAt: string | null;
  readonly source: string | null;
  readonly network: string | null;
}

export interface CollectionTraitValue {
  readonly id: string;
  readonly value: string;
  readonly normalized: string;
  readonly totalCount: number | null;
  readonly matchingCount: number | null;
  readonly supplyPercentage: number | null;
}

export interface CollectionTraitType {
  readonly id: string;
  readonly key: string;
  readonly normalized: string;
  readonly valueCount: number | null;
  readonly values: readonly CollectionTraitValue[];
}

export interface CollectionItemMetadata {
  readonly itemKey: string;
  readonly inscriptionId: string | null;
  readonly protocol: string | null;
  readonly name: string | null;
  readonly number: number | null;
  readonly image: string | null;
  readonly price: number | null;
  readonly contentType: string | null;
  readonly generationId: string | null;
  readonly rarityRank: number | null;
  readonly rarityScore: number | null;
  readonly attributes: readonly CollectionAttribute[];
}

export interface RarityQualification {
  readonly published: boolean;
  readonly method: string | null;
  readonly denominator: number | null;
  readonly tiePolicy: string | null;
  readonly withheldReason: string | null;
}

export const MISSING_TRAIT_VALUE_TOKEN = '__missing__';

export interface TraitFilterSelection {
  /** traitType normalized -> selected typedKeys or normalized display strings (OR within a type, AND across types). */
  readonly selected: Readonly<Record<string, readonly string[]>>;
  /** Optional numeric ranges per normalized trait type. */
  readonly ranges?: Readonly<Record<string, { readonly min?: number | null; readonly max?: number | null }>>;
}

export type CollectionSortMode = 'default' | 'price-asc' | 'price-desc' | 'number-asc' | 'number-desc' | 'rarity-asc';

export interface MetadataSnapshot {
  readonly schemaVersion: 'universe-metadata-snapshot-v1';
  readonly chain: string;
  readonly network: string;
  readonly protocol: string | null;
  readonly collectionKey: string;
  readonly itemKey: string;
  readonly generationId: string | null;
  readonly blockHeightAtomic: string | null;
  readonly blockHash: string | null;
  readonly observedAt: string;
  readonly memberPresent: boolean;
  readonly coverageComplete: boolean;
  readonly coverageReason: string | null;
  readonly attributes: readonly CollectionAttribute[];
}

export interface MetadataTraitDelta {
  readonly traitType: string;
  readonly kind: 'added' | 'removed' | 'changed';
  readonly before: readonly string[];
  readonly after: readonly string[];
}

export interface MetadataChangeReceipt {
  readonly schemaVersion: 'universe-metadata-change-receipt-v1';
  readonly valid: boolean;
  readonly rejectionReason: string | null;
  readonly chain: string;
  readonly network: string;
  readonly collectionKey: string;
  readonly itemKey: string;
  readonly priorGenerationId: string | null;
  readonly currentGenerationId: string | null;
  readonly ancestryDiverged: boolean;
  readonly changedMembership: boolean;
  readonly membershipDelta: 'unchanged' | 'added' | 'removed' | 'unproven_coverage_loss';
  readonly lostCoverage: boolean;
  readonly coverageNote: string | null;
  readonly changedTraits: readonly MetadataTraitDelta[];
  readonly affectedRecordKeys: readonly string[];
}

/** Removes non-printable control characters without altering valid Unicode or empty strings. */
export function sanitizeMetadataText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      continue;
    }
    out += raw[i];
  }
  return out;
}

/** Rejects javascript:, data:, vbscript: and non-HTTPS/relative URLs. */
export function sanitizeMetadataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') {return null;}
  const trimmed = sanitizeMetadataText(raw).trim();
  if (!trimmed) {return null;}
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function normalizeTraitKey(raw: string): string {
  return sanitizeMetadataText(raw).trim().toLowerCase();
}

export function formatTypedAttributeValue(value: AttributeRawValue): string {
  if (value === null) {return 'null';}
  if (typeof value === 'boolean') {return value ? 'true' : 'false';}
  if (typeof value === 'number') {return Number.isFinite(value) ? String(value) : 'invalid';}
  if (typeof value === 'string') {return value === '' ? '""' : sanitizeMetadataText(value);}
  if (Array.isArray(value)) {
    return '[' + value.map((item) => formatTypedAttributeValue(item)).join(', ') + ']';
  }
  return String(value);
}

export function typedKeyForAttributeValue(value: AttributeRawValue): string {
  if (value === null) {return 'null:null';}
  if (typeof value === 'boolean') {return `bool:${value}`;}
  if (typeof value === 'number') {return `num:${Number.isFinite(value) ? value : 'NaN'}`;}
  if (typeof value === 'string') {return `str:${sanitizeMetadataText(value).toLowerCase()}`;}
  if (Array.isArray(value)) {return `arr:[${value.map((v) => typedKeyForAttributeValue(v)).join(',')}]`;}
  return `other:${String(value)}`;
}

function coerceRawValue(raw: unknown): AttributeRawValue {
  if (raw === null || raw === undefined) {return null;}
  if (typeof raw === 'boolean') {return raw;}
  if (typeof raw === 'number') {return Number.isFinite(raw) ? raw : null;}
  if (typeof raw === 'string') {return sanitizeMetadataText(raw);}
  if (Array.isArray(raw)) {return raw.map((item) => coerceRawValue(item));}
  if (typeof raw === 'object') {
    try {
      return sanitizeMetadataText(JSON.stringify(raw));
    } catch {
      return null;
    }
  }
  return sanitizeMetadataText(String(raw));
}

/**
 * Extracts item attributes/traits from any supported upstream wire shape
 * (`attributes`, `traits`, `meta.attributes`, `metadata.attributes`, or plain key/value maps).
 * Preserves repeated trait_type entries, 0, false, null, empty strings, Unicode, and arrays.
 */
export function extractItemAttributes(rawRow: unknown): CollectionAttribute[] {
  if (!rawRow || typeof rawRow !== 'object') {return [];}
  const row = rawRow as Record<string, unknown>;
  const meta = (row['meta'] && typeof row['meta'] === 'object' ? row['meta'] : null) as Record<string, unknown> | null;
  const metadata = (row['metadata'] && typeof row['metadata'] === 'object' ? row['metadata'] : null) as Record<string, unknown> | null;
  const listingAsk = ((row['listingData'] as Record<string, unknown> | undefined)?.['ask'] ?? null) as Record<string, unknown> | null;

  const candidate =
    row['attributes'] ??
    row['traits'] ??
    meta?.['attributes'] ??
    meta?.['traits'] ??
    metadata?.['attributes'] ??
    metadata?.['traits'] ??
    listingAsk?.['attributes'] ??
    null;

  const out: CollectionAttribute[] = [];
  if (Array.isArray(candidate)) {
    for (let i = 0; i < candidate.length; i++) {
      const entry = candidate[i];
      if (!entry || typeof entry !== 'object') {continue;}
      const rec = entry as Record<string, unknown>;
      const rawKey = rec['trait_type'] ?? rec['traitType'] ?? rec['key'] ?? rec['name'] ?? rec['type'];
      if (typeof rawKey !== 'string') {continue;}
      const traitType = sanitizeMetadataText(rawKey).trim();
      if (!traitType) {continue;}
      const hasExplicitValue = 'value' in rec || 'val' in rec;
      const rawVal = 'value' in rec ? rec['value'] : 'val' in rec ? rec['val'] : null;
      const value = hasExplicitValue ? coerceRawValue(rawVal) : null;
      out.push({
        traitType,
        normalizedType: normalizeTraitKey(traitType),
        value,
        displayValue: formatTypedAttributeValue(value),
        typedKey: typedKeyForAttributeValue(value),
        ordinalIndex: out.length,
      });
    }
    return out;
  }

  if (candidate && typeof candidate === 'object') {
    for (const [k, rawVal] of Object.entries(candidate as Record<string, unknown>)) {
      const traitType = sanitizeMetadataText(k).trim();
      if (!traitType) {continue;}
      const value = coerceRawValue(rawVal);
      out.push({
        traitType,
        normalizedType: normalizeTraitKey(traitType),
        value,
        displayValue: formatTypedAttributeValue(value),
        typedKey: typedKeyForAttributeValue(value),
        ordinalIndex: out.length,
      });
    }
  }
  return out;
}

/**
 * Publishes rarity ranks ONLY when the collection population is proved complete.
 * Withholds ranks with an explicit reason whenever status !== 'ready',
 * coverage < 100%, or catalog/indexer supply disagrees.
 */
export function evaluateRarityQualification(health: CollectionHealth | null): RarityQualification {
  if (!health) {
    return {
      published: false,
      method: null,
      denominator: null,
      tiePolicy: null,
      withheldReason: 'Rarity withheld: collection completeness metadata is unavailable.',
    };
  }
  if (health.status !== 'ready') {
    return {
      published: false,
      method: null,
      denominator: health.supply,
      tiePolicy: null,
      withheldReason: `Rarity withheld: collection status is "${health.status}" rather than ready.`,
    };
  }
  const invalidMeta =
    health.metadataCoverage === null ||
    !Number.isFinite(health.metadataCoverage) ||
    health.metadataCoverage < 100 ||
    health.metadataCoverage > 100;
  const invalidTraits =
    health.traitCoverage === null ||
    !Number.isFinite(health.traitCoverage) ||
    health.traitCoverage < 100 ||
    health.traitCoverage > 100;
  if (invalidMeta || invalidTraits) {
    return {
      published: false,
      method: null,
      denominator: health.supply,
      tiePolicy: null,
      withheldReason: `Rarity withheld: coverage is invalid or incomplete (metadata ${health.metadataCoverage ?? 'unknown'}%, traits ${health.traitCoverage ?? 'unknown'}%).`,
    };
  }
  if (health.supply === null || health.supply <= 0) {
    return {
      published: false,
      method: null,
      denominator: null,
      tiePolicy: null,
      withheldReason: 'Rarity withheld: total population supply is unknown.',
    };
  }
  if (health.catalogSupply !== null && health.catalogSupply !== health.supply) {
    return {
      published: false,
      method: null,
      denominator: health.supply,
      tiePolicy: null,
      withheldReason: `Rarity withheld: catalog supply (${health.catalogSupply}) differs from indexed supply (${health.supply}).`,
    };
  }
  return {
    published: true,
    method: 'trait-frequency-sum-v1',
    denominator: health.supply,
    tiePolicy: 'competition-ranking (1, 1, 3)',
    withheldReason: null,
  };
}

/**
 * Filters items with multi-value OR within each trait type and AND across trait types.
 * Supports explicit MISSING_TRAIT_VALUE_TOKEN and numeric ranges.
 */
export function filterCollectionItems<T extends Pick<CollectionItemMetadata, 'attributes' | 'price' | 'number' | 'rarityRank'>>(
  items: readonly T[],
  selection: TraitFilterSelection,
  sort: CollectionSortMode = 'default',
  rarityPublished = false,
): T[] {
  const activeEntries = Object.entries(selection.selected).filter(([, vals]) => vals.length > 0);
  const rangeEntries = Object.entries(selection.ranges ?? {}).filter(
    ([, r]) => (r.min !== null && r.min !== undefined) || (r.max !== null && r.max !== undefined),
  );

  const filtered = items.filter((item) => {
    for (const [normType, wantedValues] of activeEntries) {
      const attrs = item.attributes.filter((a) => a.normalizedType === normType);
      const wantsMissing = wantedValues.includes(MISSING_TRAIT_VALUE_TOKEN);
      const matchesMissing = wantsMissing && attrs.length === 0;
      const matchesValue = attrs.some((a) =>
        wantedValues.includes(a.typedKey) ||
        wantedValues.includes(a.displayValue.toLowerCase()),
      );
      if (!matchesMissing && !matchesValue) {
        return false;
      }
    }
    for (const [normType, range] of rangeEntries) {
      const numericVals = item.attributes
        .filter((a) => a.normalizedType === normType && typeof a.value === 'number' && Number.isFinite(a.value))
        .map((a) => a.value as number);
      if (!numericVals.length) {return false;}
      const inRange = numericVals.some((v) =>
        (range.min === null || range.min === undefined || v >= range.min) &&
        (range.max === null || range.max === undefined || v <= range.max),
      );
      if (!inRange) {return false;}
    }
    return true;
  });

  if (sort === 'default') {return filtered;}
  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sort === 'price-asc') {
      return (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY);
    }
    if (sort === 'price-desc') {
      return (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY);
    }
    if (sort === 'number-asc') {
      return (a.number ?? Number.POSITIVE_INFINITY) - (b.number ?? Number.POSITIVE_INFINITY);
    }
    if (sort === 'number-desc') {
      return (b.number ?? Number.NEGATIVE_INFINITY) - (a.number ?? Number.NEGATIVE_INFINITY);
    }
    if (sort === 'rarity-asc' && rarityPublished) {
      return (a.rarityRank ?? Number.POSITIVE_INFINITY) - (b.rarityRank ?? Number.POSITIVE_INFINITY);
    }
    return 0;
  });
  return sorted;
}

/** Encodes active trait filters into a deterministic URL query string value. */
export function encodeTraitFilterParam(selection: TraitFilterSelection): string | null {
  const parts: string[] = [];
  for (const [key, vals] of Object.entries(selection.selected).sort(([a], [b]) => a.localeCompare(b))) {
    if (!vals.length) {continue;}
    const unique = Array.from(new Set(vals)).sort();
    parts.push(`${encodeURIComponent(key)}=${unique.map((v) => encodeURIComponent(v)).join(',')}`);
  }
  return parts.length ? parts.join(';') : null;
}

/** Decodes a URL `traits` query param back into a TraitFilterSelection. */
export function decodeTraitFilterParam(raw: string | null | undefined): TraitFilterSelection {
  if (!raw || !raw.trim()) {return { selected: {} };}
  const selected: Record<string, string[]> = {};
  for (const pair of raw.split(';')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) {continue;}
    try {
      const key = normalizeTraitKey(decodeURIComponent(pair.slice(0, eq)));
      const vals = pair
        .slice(eq + 1)
        .split(',')
        .map((v) => decodeURIComponent(v))
        .filter((v) => v.length > 0);
      if (key && vals.length) {
        selected[key] = Array.from(new Set(vals));
      }
    } catch {
      // Ignore malformed percent-encoding safely.
    }
  }
  return { selected };
}

/**
 * Local Metadata Change Receipt: compares two pinned snapshots for the same asset.
 * Separates changed traits, changed membership, and lost coverage; never treats
 * lost coverage as a removal or false empty history.
 */
export function compareMetadataSnapshots(
  prior: MetadataSnapshot,
  current: MetadataSnapshot,
): MetadataChangeReceipt {
  if (
    prior.chain !== current.chain ||
    prior.network !== current.network ||
    prior.collectionKey !== current.collectionKey ||
    prior.itemKey !== current.itemKey
  ) {
    return {
      schemaVersion: 'universe-metadata-change-receipt-v1',
      valid: false,
      rejectionReason: 'Cross-scope snapshot comparison rejected: chain, network, collectionKey, and itemKey must match.',
      chain: current.chain,
      network: current.network,
      collectionKey: current.collectionKey,
      itemKey: current.itemKey,
      priorGenerationId: prior.generationId,
      currentGenerationId: current.generationId,
      ancestryDiverged: false,
      changedMembership: false,
      membershipDelta: 'unchanged',
      lostCoverage: false,
      coverageNote: null,
      changedTraits: [],
      affectedRecordKeys: [],
    };
  }

  const ancestryDiverged =
    prior.blockHeightAtomic !== null &&
    current.blockHeightAtomic !== null &&
    prior.blockHeightAtomic === current.blockHeightAtomic &&
    prior.blockHash !== null &&
    current.blockHash !== null &&
    prior.blockHash !== current.blockHash;

  const lostCoverage = prior.coverageComplete && !current.coverageComplete;
  let membershipDelta: MetadataChangeReceipt['membershipDelta'] = 'unchanged';
  if (prior.memberPresent && !current.memberPresent) {
    membershipDelta = current.coverageComplete ? 'removed' : 'unproven_coverage_loss';
  } else if (!prior.memberPresent && current.memberPresent) {
    membershipDelta = 'added';
  }
  const changedMembership = membershipDelta === 'added' || membershipDelta === 'removed';

  const groupByType = (attrs: readonly CollectionAttribute[]): Map<string, string[]> => {
    const map = new Map<string, string[]>();
    for (const a of attrs) {
      const list = map.get(a.traitType) ?? [];
      list.push(a.typedKey);
      map.set(a.traitType, list);
    }
    return map;
  };

  const beforeMap = groupByType(prior.attributes);
  const afterMap = groupByType(current.attributes);
  const allTypes = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()])).sort();
  const changedTraits: MetadataTraitDelta[] = [];

  if (current.coverageComplete) {
    for (const traitType of allTypes) {
      const before = beforeMap.get(traitType) ?? [];
      const after = afterMap.get(traitType) ?? [];
      const same = before.length === after.length && before.every((v, idx) => v === after[idx]);
      if (same) {continue;}
      changedTraits.push({
        traitType,
        kind: before.length === 0 ? 'added' : after.length === 0 ? 'removed' : 'changed',
        before,
        after,
      });
    }
  }

  const affectedRecordKeys =
    changedMembership || changedTraits.length > 0 || lostCoverage || ancestryDiverged
      ? [`${current.chain}:${current.network}:${current.collectionKey}:${current.itemKey}`]
      : [];

  return {
    schemaVersion: 'universe-metadata-change-receipt-v1',
    valid: true,
    rejectionReason: null,
    chain: current.chain,
    network: current.network,
    collectionKey: current.collectionKey,
    itemKey: current.itemKey,
    priorGenerationId: prior.generationId,
    currentGenerationId: current.generationId,
    ancestryDiverged,
    changedMembership,
    membershipDelta,
    lostCoverage,
    coverageNote: lostCoverage
      ? current.coverageReason ?? 'Current snapshot coverage is incomplete; missing traits or membership are not treated as removals.'
      : null,
    changedTraits,
    affectedRecordKeys,
  };
}

export interface PinnedPageSession {
  readonly slug: string;
  readonly protocol: string | null;
  readonly network: string | null;
  readonly generationId: string | null;
  readonly traitIndexGeneration: string | null;
  readonly inventoryHash: string | null;
  readonly sort: CollectionSortMode;
  readonly filterKey: string;
  readonly seenCursors: ReadonlySet<string>;
  readonly seenItemKeys: ReadonlySet<string>;
}

export interface IncomingPageCandidate<T extends { itemKey: string; protocol: string | null; generationId: string | null }> {
  readonly requestSlug: string;
  readonly cursor: string;
  readonly pageGenerationId: string | null;
  readonly traitIndexGeneration?: string | null;
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export interface PageValidationResult<T> {
  readonly accepted: boolean;
  readonly quarantinedCursor: string | null;
  readonly rejectionReason: string | null;
  readonly acceptedItems: readonly T[];
  readonly nextCursor: string | null;
}

/**
 * Validates a paginated collection response BEFORE appending a single row.
 * Rejects foreign generations, missing generation markers when pinned,
 * traitIndexGeneration mismatches, empty terminal drift, delayed old-slug
 * responses, repeated cursors, and per-item foreign generations; preserves
 * verified rows and quarantines the cursor on any mismatch.
 */
export function validateNextPageSession<T extends { itemKey: string; protocol: string | null; generationId: string | null }>(
  pinned: PinnedPageSession,
  incoming: IncomingPageCandidate<T>,
): PageValidationResult<T> {
  if (incoming.requestSlug !== pinned.slug) {
    return {
      accepted: false,
      quarantinedCursor: incoming.cursor,
      rejectionReason: 'Delayed response for a previous collection slug was rejected.',
      acceptedItems: [],
      nextCursor: null,
    };
  }
  if (pinned.seenCursors.has(incoming.cursor)) {
    return {
      accepted: false,
      quarantinedCursor: incoming.cursor,
      rejectionReason: 'Repeated pagination cursor was quarantined to prevent duplicate paging.',
      acceptedItems: [],
      nextCursor: null,
    };
  }
  if (pinned.generationId !== null) {
    if (!incoming.pageGenerationId) {
      return {
        accepted: false,
        quarantinedCursor: incoming.cursor,
        rejectionReason: 'Page omitted its snapshot generation marker while pinned to an active generation.',
        acceptedItems: [],
        nextCursor: null,
      };
    }
    if (incoming.pageGenerationId !== pinned.generationId) {
      return {
        accepted: false,
        quarantinedCursor: incoming.cursor,
        rejectionReason: `Foreign snapshot generation (${incoming.pageGenerationId}) rejected before append; pinned to ${pinned.generationId}.`,
        acceptedItems: [],
        nextCursor: null,
      };
    }
  }
  const incomingTraitGen = incoming.traitIndexGeneration ?? null;
  if (pinned.traitIndexGeneration !== null && incomingTraitGen !== null && incomingTraitGen !== pinned.traitIndexGeneration) {
    return {
      accepted: false,
      quarantinedCursor: incoming.cursor,
      rejectionReason: `Trait index generation changed (${incomingTraitGen} vs ${pinned.traitIndexGeneration}); page rejected before append.`,
      acceptedItems: [],
      nextCursor: null,
    };
  }

  const deduped: T[] = [];
  const localSeen = new Set<string>(pinned.seenItemKeys);
  for (const item of incoming.items) {
    if (pinned.generationId !== null && item.generationId !== null && item.generationId !== pinned.generationId) {
      return {
        accepted: false,
        quarantinedCursor: incoming.cursor,
        rejectionReason: `Item ${item.itemKey} carried foreign generation ${item.generationId} (pinned ${pinned.generationId}); entire page rejected before append.`,
        acceptedItems: [],
        nextCursor: null,
      };
    }
    if (pinned.generationId !== null && item.generationId === null && incoming.pageGenerationId !== pinned.generationId) {
      return {
        accepted: false,
        quarantinedCursor: incoming.cursor,
        rejectionReason: `Item ${item.itemKey} lacked generation marker under mismatched page; rejected before append.`,
        acceptedItems: [],
        nextCursor: null,
      };
    }
    const nativeKey = `${item.protocol ?? 'unknown'}:${item.itemKey}`;
    if (!localSeen.has(nativeKey)) {
      localSeen.add(nativeKey);
      deduped.push(item);
    }
  }

  const nextCursor =
    incoming.nextCursor && incoming.nextCursor !== incoming.cursor && !pinned.seenCursors.has(incoming.nextCursor)
      ? incoming.nextCursor
      : null;

  return {
    accepted: true,
    quarantinedCursor: null,
    rejectionReason: null,
    acceptedItems: deduped,
    nextCursor,
  };
}

export type EvidenceSurface = 'explorer' | 'core' | 'inscribe' | 'wallet';

export interface SurfaceAssetEvidence {
  readonly surface: EvidenceSurface;
  readonly chain: string;
  readonly network: string;
  readonly blockHash: string | null;
  readonly itemKey: string;
  readonly authority: string;
  readonly generationId: string | null;
  readonly observedAt: string;
  readonly memberPresent: boolean;
  readonly coverageComplete: boolean;
  readonly ownerFingerprint: string | null;
  readonly priceAtomic: string | null;
  readonly attributes: readonly CollectionAttribute[];
}

export interface CrossSurfaceEvidenceDiff {
  readonly schemaVersion: 'universe-cross-surface-evidence-diff-v1';
  readonly comparable: boolean;
  readonly rejectionReason: string | null;
  readonly surfaces: readonly [EvidenceSurface, EvidenceSurface];
  readonly blockHashMatched: boolean;
  readonly generationMatched: boolean;
  readonly membershipChanged: boolean;
  readonly metadataChanged: boolean;
  readonly priceChanged: boolean;
  readonly ownershipChanged: boolean;
  readonly coverageDegraded: boolean;
  readonly redactedSummary: string;
}

/**
 * Deterministic cross-surface per-asset evidence comparison across Explorer,
 * Core, Inscribe, and Wallet. Separates membership, metadata, price, ownership,
 * and coverage drift without background tracking or leaking raw owner addresses.
 */
export function compareAssetEvidence(
  left: SurfaceAssetEvidence,
  right: SurfaceAssetEvidence,
): CrossSurfaceEvidenceDiff {
  if (left.chain !== right.chain || left.network !== right.network || left.itemKey !== right.itemKey) {
    return {
      schemaVersion: 'universe-cross-surface-evidence-diff-v1',
      comparable: false,
      rejectionReason: 'Cross-surface comparison requires matching chain, network, and itemKey.',
      surfaces: [left.surface, right.surface],
      blockHashMatched: false,
      generationMatched: false,
      membershipChanged: false,
      metadataChanged: false,
      priceChanged: false,
      ownershipChanged: false,
      coverageDegraded: false,
      redactedSummary: 'Incomparable asset scopes.',
    };
  }
  const blockHashMatched = Boolean(left.blockHash && right.blockHash && left.blockHash === right.blockHash);
  const generationMatched = Boolean(left.generationId && right.generationId && left.generationId === right.generationId);
  const coverageDegraded = !left.coverageComplete || !right.coverageComplete;
  const membershipChanged = !coverageDegraded && left.memberPresent !== right.memberPresent;
  const leftKeys = left.attributes
    .map(a => JSON.stringify([a.normalizedType, a.typedKey]))
    .sort()
    .join('\u0000');
  const rightKeys = right.attributes
    .map(a => JSON.stringify([a.normalizedType, a.typedKey]))
    .sort()
    .join('\u0000');
  const metadataChanged = !coverageDegraded && leftKeys !== rightKeys;
  const priceChanged = (left.priceAtomic ?? null) !== (right.priceAtomic ?? null);
  const ownershipChanged = (left.ownerFingerprint ?? null) !== (right.ownerFingerprint ?? null);

  const notes: string[] = [];
  if (coverageDegraded) {notes.push('coverage incomplete on one or more surfaces');}
  if (!blockHashMatched) {notes.push('different block hashes');}
  if (!generationMatched) {notes.push('different snapshot generations');}
  if (membershipChanged) {notes.push('collection membership differs');}
  if (metadataChanged) {notes.push('trait metadata differs');}
  if (priceChanged) {notes.push('listed price differs');}
  if (ownershipChanged) {notes.push('ownership differs');}

  return {
    schemaVersion: 'universe-cross-surface-evidence-diff-v1',
    comparable: true,
    rejectionReason: null,
    surfaces: [left.surface, right.surface],
    blockHashMatched,
    generationMatched,
    membershipChanged,
    metadataChanged,
    priceChanged,
    ownershipChanged,
    coverageDegraded,
    redactedSummary: notes.length ? notes.join('; ') : 'Exact parity across compared surfaces.',
  };
}
