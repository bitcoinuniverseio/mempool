import DB from '../../../database';
import {
  PQSB_MAINNET_START_HEIGHT,
  PQSB_RULES_REVISION,
  PqsbAttributedEstimate,
  PqsbCoverageStatus,
  PqsbFeedItem,
  PqsbFeedSummary,
  PqsbLayoutId,
  PqsbTxFundingLink,
  PqsbVerificationChecks,
} from './pqsb.models';
import { PQSB_PROFILE_BY_ID } from './pqsb-verifier';

export const PQSB_SCHEMA_QUERIES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS intelligence_pqsb_blocks (
    chain VARCHAR(16) NOT NULL,
    network VARCHAR(16) NOT NULL,
    height INT UNSIGNED NOT NULL,
    block_hash CHAR(64) NOT NULL,
    prev_block_hash CHAR(64) NOT NULL,
    block_time INT UNSIGNED NOT NULL,
    tx_count INT UNSIGNED NOT NULL,
    recognized_spends INT UNSIGNED NOT NULL DEFAULT 0,
    unknown_candidates INT UNSIGNED NOT NULL DEFAULT 0,
    rules_revision VARCHAR(32) NOT NULL,
    indexed_at DATETIME(6) NOT NULL,
    PRIMARY KEY (chain, network, height),
    KEY idx_pqsb_blocks_hash (chain, network, block_hash)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
  `CREATE TABLE IF NOT EXISTS intelligence_pqsb_events (
    chain VARCHAR(16) NOT NULL,
    network VARCHAR(16) NOT NULL,
    event_key VARCHAR(80) NOT NULL,
    txid CHAR(64) NOT NULL,
    vin INT UNSIGNED NOT NULL,
    height INT UNSIGNED NOT NULL,
    block_hash CHAR(64) NOT NULL,
    block_time INT UNSIGNED NOT NULL,
    funding_txid CHAR(64) NOT NULL,
    funding_vout INT UNSIGNED NOT NULL,
    funding_height INT UNSIGNED NULL,
    input_value_sats BIGINT UNSIGNED NOT NULL,
    tx_fee_sats BIGINT UNSIGNED NULL,
    tx_vsize INT UNSIGNED NULL,
    tx_output_total_sats BIGINT UNSIGNED NULL,
    outcome VARCHAR(32) NOT NULL,
    layout VARCHAR(32) NULL,
    witness_script_sha256 CHAR(64) NULL,
    witness_script_bytes INT UNSIGNED NULL,
    witness_items INT UNSIGNED NULL,
    d_lengths_json JSON NULL,
    attributed_estimate_json JSON NULL,
    checks_json JSON NOT NULL,
    rules_revision VARCHAR(32) NOT NULL,
    PRIMARY KEY (chain, network, event_key),
    KEY idx_pqsb_feed (chain, network, outcome, height, txid, vin),
    KEY idx_pqsb_txid (chain, network, txid),
    KEY idx_pqsb_funding (chain, network, funding_txid, funding_vout)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
  `CREATE TABLE IF NOT EXISTS intelligence_pqsb_state (
    chain VARCHAR(16) NOT NULL,
    network VARCHAR(16) NOT NULL,
    start_height INT UNSIGNED NOT NULL,
    indexed_tip_height INT UNSIGNED NULL,
    indexed_tip_hash CHAR(64) NULL,
    observed_tip_height INT UNSIGNED NULL,
    observed_tip_hash CHAR(64) NULL,
    reorg_count INT UNSIGNED NOT NULL DEFAULT 0,
    gap_note VARCHAR(255) NULL,
    last_error VARCHAR(255) NULL,
    rules_revision VARCHAR(32) NOT NULL,
    last_synced_at DATETIME(6) NULL,
    PRIMARY KEY (chain, network)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
];

export interface StoredPqsbBlock {
  height: number;
  blockHash: string;
  prevBlockHash: string;
  blockTime: number;
  txCount: number;
  recognizedSpends: number;
  unknownCandidates: number;
  rulesRevision: string;
}

export interface StoredPqsbState {
  startHeight: number;
  indexedTipHeight: number | null;
  indexedTipHash: string | null;
  observedTipHeight: number | null;
  observedTipHash: string | null;
  reorgCount: number;
  gapNote: string | null;
  lastError: string | null;
  rulesRevision: string;
  lastSyncedAt: string | null;
}

export interface PqsbFeedCursor {
  h: number;
  t: string;
  v: number;
}

export interface PqsbFeedQuery {
  limit: number;
  cursor?: PqsbFeedCursor | null;
  layout?: PqsbLayoutId | null;
  includeUnknown?: boolean;
}

export interface PqsbStorage {
  ensureSchema(): Promise<void>;
  getState(chain: string, network: string): Promise<StoredPqsbState | null>;
  getBlock(chain: string, network: string, height: number): Promise<StoredPqsbBlock | null>;
  commitBlock(
    chain: string,
    network: string,
    block: StoredPqsbBlock,
    events: readonly PqsbFeedItem[],
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void>;
  rollbackFromHeight(
    chain: string,
    network: string,
    fromHeight: number,
    newTipHeight: number | null,
    newTipHash: string | null,
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void>;
  updateObservedTip(
    chain: string,
    network: string,
    observedTipHeight: number,
    observedTipHash: string,
    gapNote: string | null,
    lastError: string | null
  ): Promise<void>;
  queryFeed(
    chain: string,
    network: string,
    query: PqsbFeedQuery
  ): Promise<{ items: PqsbFeedItem[]; nextCursor: string | null }>;
  queryByTxid(
    chain: string,
    network: string,
    txid: string
  ): Promise<{
    spends: PqsbFeedItem[];
    fundingLinks: PqsbTxFundingLink[];
    unknownCandidatesExcluded: number;
  }>;
  getSummary(chain: string, network: string): Promise<PqsbFeedSummary>;
}

export function encodePqsbCursor(cursor: PqsbFeedCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodePqsbCursor(raw: string): PqsbFeedCursor | null {
  if (!raw || raw.length > 256) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Number.isSafeInteger(parsed.h) ||
      parsed.h < 0 ||
      typeof parsed.t !== 'string' ||
      !/^[0-9a-f]{64}$/.test(parsed.t) ||
      !Number.isSafeInteger(parsed.v) ||
      parsed.v < 0
    ) {
      return null;
    }
    return { h: parsed.h, t: parsed.t, v: parsed.v };
  } catch {
    return null;
  }
}

export function deriveCoverage(state: StoredPqsbState | null, enabled: boolean): PqsbCoverageStatus {
  if (!enabled) {
    return {
      status: 'unavailable',
      startHeight: PQSB_MAINNET_START_HEIGHT,
      indexedTipHeight: state?.indexedTipHeight ?? null,
      indexedTipHash: state?.indexedTipHash ?? null,
      observedTipHeight: state?.observedTipHeight ?? null,
      observedTipHash: state?.observedTipHash ?? null,
      lagBlocks: null,
      lastSyncedAt: state?.lastSyncedAt ?? null,
      reorgCount: state?.reorgCount ?? 0,
      gapNote: 'PQSB-SegWit indexer is disabled on this deployment.',
    };
  }
  if (!state || state.observedTipHeight === null) {
    return {
      status: 'syncing',
      startHeight: PQSB_MAINNET_START_HEIGHT,
      indexedTipHeight: state?.indexedTipHeight ?? null,
      indexedTipHash: state?.indexedTipHash ?? null,
      observedTipHeight: null,
      observedTipHash: null,
      lagBlocks: null,
      lastSyncedAt: state?.lastSyncedAt ?? null,
      reorgCount: state?.reorgCount ?? 0,
      gapNote: state?.gapNote ?? null,
    };
  }
  const lagBlocks =
    state.indexedTipHeight !== null
      ? Math.max(0, state.observedTipHeight - state.indexedTipHeight)
      : Math.max(0, state.observedTipHeight - state.startHeight + 1);
  let status: PqsbCoverageStatus['status'] = 'complete';
  if (state.gapNote) {
    status = 'incomplete';
  } else if (state.indexedTipHeight === null || lagBlocks > 2) {
    status = 'syncing';
  }
  return {
    status,
    startHeight: state.startHeight,
    indexedTipHeight: state.indexedTipHeight,
    indexedTipHash: state.indexedTipHash,
    observedTipHeight: state.observedTipHeight,
    observedTipHash: state.observedTipHash,
    lagBlocks,
    lastSyncedAt: state.lastSyncedAt,
    reorgCount: state.reorgCount,
    gapNote: state.gapNote,
  };
}

function parseJsonColumn<T>(value: unknown): T | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

function rowToFeedItem(row: Record<string, any>): PqsbFeedItem {
  const layout = (row.layout || null) as PqsbLayoutId | null;
  const profile = layout ? PQSB_PROFILE_BY_ID[layout] : null;
  return {
    eventKey: String(row.event_key),
    txid: String(row.txid),
    vin: Number(row.vin),
    height: Number(row.height),
    blockHash: String(row.block_hash),
    blockTime: Number(row.block_time),
    status: 'confirmed',
    funding: {
      txid: String(row.funding_txid),
      vout: Number(row.funding_vout),
      height: row.funding_height !== null && row.funding_height !== undefined ? Number(row.funding_height) : null,
    },
    inputValueSats: String(row.input_value_sats),
    txFeeSats: row.tx_fee_sats !== null && row.tx_fee_sats !== undefined ? String(row.tx_fee_sats) : null,
    txVsize: row.tx_vsize !== null && row.tx_vsize !== undefined ? Number(row.tx_vsize) : null,
    txOutputTotalSats:
      row.tx_output_total_sats !== null && row.tx_output_total_sats !== undefined
        ? String(row.tx_output_total_sats)
        : null,
    outcome: row.outcome === 'unknown_layout' ? 'unknown_layout' : 'recognized_spend',
    layout,
    layoutTitle: profile?.title ?? null,
    layoutDetail: profile?.detail ?? null,
    witnessScriptSha256: row.witness_script_sha256 ? String(row.witness_script_sha256) : null,
    witnessScriptBytes:
      row.witness_script_bytes !== null && row.witness_script_bytes !== undefined
        ? Number(row.witness_script_bytes)
        : null,
    witnessItems:
      row.witness_items !== null && row.witness_items !== undefined ? Number(row.witness_items) : null,
    dLengths: parseJsonColumn<number[]>(row.d_lengths_json),
    checks: parseJsonColumn<PqsbVerificationChecks>(row.checks_json)!,
    attributedEstimate: parseJsonColumn<PqsbAttributedEstimate>(row.attributed_estimate_json),
    rulesRevision: String(row.rules_revision || PQSB_RULES_REVISION),
  };
}

export class MariaDbPqsbStorage implements PqsbStorage {
  private schemaReady = false;

  /** @asyncUnsafe */
  async ensureSchema(): Promise<void> {
    if (this.schemaReady) {
      return;
    }
    for (const sql of PQSB_SCHEMA_QUERIES) {
      await DB.query(sql);
    }
    this.schemaReady = true;
  }

  /** @asyncUnsafe */
  async getState(chain: string, network: string): Promise<StoredPqsbState | null> {
    await this.ensureSchema();
    const [rows]: any = await DB.query(
      `SELECT start_height, indexed_tip_height, indexed_tip_hash, observed_tip_height, observed_tip_hash,
              reorg_count, gap_note, last_error, rules_revision, last_synced_at
       FROM intelligence_pqsb_state WHERE chain = ? AND network = ?`,
      [chain, network]
    );
    if (!Array.isArray(rows) || !rows.length) {
      return null;
    }
    const r = rows[0];
    return {
      startHeight: Number(r.start_height),
      indexedTipHeight: r.indexed_tip_height !== null ? Number(r.indexed_tip_height) : null,
      indexedTipHash: r.indexed_tip_hash ? String(r.indexed_tip_hash) : null,
      observedTipHeight: r.observed_tip_height !== null ? Number(r.observed_tip_height) : null,
      observedTipHash: r.observed_tip_hash ? String(r.observed_tip_hash) : null,
      reorgCount: Number(r.reorg_count || 0),
      gapNote: r.gap_note ? String(r.gap_note) : null,
      lastError: r.last_error ? String(r.last_error) : null,
      rulesRevision: String(r.rules_revision || PQSB_RULES_REVISION),
      lastSyncedAt: r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null,
    };
  }

  /** @asyncUnsafe */
  async getBlock(chain: string, network: string, height: number): Promise<StoredPqsbBlock | null> {
    await this.ensureSchema();
    const [rows]: any = await DB.query(
      `SELECT height, block_hash, prev_block_hash, block_time, tx_count, recognized_spends, unknown_candidates, rules_revision
       FROM intelligence_pqsb_blocks WHERE chain = ? AND network = ? AND height = ?`,
      [chain, network, height]
    );
    if (!Array.isArray(rows) || !rows.length) {
      return null;
    }
    const r = rows[0];
    return {
      height: Number(r.height),
      blockHash: String(r.block_hash),
      prevBlockHash: String(r.prev_block_hash),
      blockTime: Number(r.block_time),
      txCount: Number(r.tx_count),
      recognizedSpends: Number(r.recognized_spends),
      unknownCandidates: Number(r.unknown_candidates),
      rulesRevision: String(r.rules_revision),
    };
  }

  /** @asyncUnsafe */
  async commitBlock(
    chain: string,
    network: string,
    block: StoredPqsbBlock,
    events: readonly PqsbFeedItem[],
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void> {
    await this.ensureSchema();
    const now = new Date();
    const queries: { query: string; params: any[] }[] = [
      {
        query: `REPLACE INTO intelligence_pqsb_blocks
          (chain, network, height, block_hash, prev_block_hash, block_time, tx_count, recognized_spends, unknown_candidates, rules_revision, indexed_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          chain,
          network,
          block.height,
          block.blockHash,
          block.prevBlockHash,
          block.blockTime,
          block.txCount,
          block.recognizedSpends,
          block.unknownCandidates,
          block.rulesRevision,
          now,
        ],
      },
      {
        query: `DELETE FROM intelligence_pqsb_events WHERE chain = ? AND network = ? AND height = ?`,
        params: [chain, network, block.height],
      },
    ];

    for (const ev of events) {
      queries.push({
        query: `INSERT INTO intelligence_pqsb_events
          (chain, network, event_key, txid, vin, height, block_hash, block_time,
           funding_txid, funding_vout, funding_height, input_value_sats,
           tx_fee_sats, tx_vsize, tx_output_total_sats, outcome, layout,
           witness_script_sha256, witness_script_bytes, witness_items,
           d_lengths_json, attributed_estimate_json, checks_json, rules_revision)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          chain,
          network,
          ev.eventKey,
          ev.txid,
          ev.vin,
          ev.height,
          ev.blockHash,
          ev.blockTime,
          ev.funding.txid,
          ev.funding.vout,
          ev.funding.height,
          ev.inputValueSats,
          ev.txFeeSats,
          ev.txVsize,
          ev.txOutputTotalSats,
          ev.outcome,
          ev.layout,
          ev.witnessScriptSha256,
          ev.witnessScriptBytes,
          ev.witnessItems,
          ev.dLengths ? JSON.stringify(ev.dLengths) : null,
          ev.attributedEstimate ? JSON.stringify(ev.attributedEstimate) : null,
          JSON.stringify(ev.checks),
          ev.rulesRevision,
        ],
      });
    }

    queries.push({
      query: `INSERT INTO intelligence_pqsb_state
        (chain, network, start_height, indexed_tip_height, indexed_tip_hash, observed_tip_height, observed_tip_hash, reorg_count, gap_note, last_error, rules_revision, last_synced_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?)
        ON DUPLICATE KEY UPDATE
          indexed_tip_height = VALUES(indexed_tip_height),
          indexed_tip_hash = VALUES(indexed_tip_hash),
          observed_tip_height = VALUES(observed_tip_height),
          observed_tip_hash = VALUES(observed_tip_hash),
          gap_note = NULL,
          last_error = NULL,
          rules_revision = VALUES(rules_revision),
          last_synced_at = VALUES(last_synced_at)`,
      params: [
        chain,
        network,
        PQSB_MAINNET_START_HEIGHT,
        block.height,
        block.blockHash,
        observedTipHeight,
        observedTipHash,
        block.rulesRevision,
        now,
      ],
    });

    await DB.$atomicQuery(queries);
  }

  /** @asyncUnsafe */
  async rollbackFromHeight(
    chain: string,
    network: string,
    fromHeight: number,
    newTipHeight: number | null,
    newTipHash: string | null,
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void> {
    await this.ensureSchema();
    const now = new Date();
    await DB.$atomicQuery([
      {
        query: `DELETE FROM intelligence_pqsb_events WHERE chain = ? AND network = ? AND height >= ?`,
        params: [chain, network, fromHeight],
      },
      {
        query: `DELETE FROM intelligence_pqsb_blocks WHERE chain = ? AND network = ? AND height >= ?`,
        params: [chain, network, fromHeight],
      },
      {
        query: `INSERT INTO intelligence_pqsb_state
          (chain, network, start_height, indexed_tip_height, indexed_tip_hash, observed_tip_height, observed_tip_hash, reorg_count, gap_note, last_error, rules_revision, last_synced_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL, ?, ?)
          ON DUPLICATE KEY UPDATE
            indexed_tip_height = VALUES(indexed_tip_height),
            indexed_tip_hash = VALUES(indexed_tip_hash),
            observed_tip_height = VALUES(observed_tip_height),
            observed_tip_hash = VALUES(observed_tip_hash),
            reorg_count = reorg_count + 1,
            rules_revision = VALUES(rules_revision),
            last_synced_at = VALUES(last_synced_at)`,
        params: [
          chain,
          network,
          PQSB_MAINNET_START_HEIGHT,
          newTipHeight,
          newTipHash,
          observedTipHeight,
          observedTipHash,
          PQSB_RULES_REVISION,
          now,
        ],
      },
    ]);
  }

  /** @asyncUnsafe */
  async updateObservedTip(
    chain: string,
    network: string,
    observedTipHeight: number,
    observedTipHash: string,
    gapNote: string | null,
    lastError: string | null
  ): Promise<void> {
    await this.ensureSchema();
    const now = new Date();
    await DB.query(
      `INSERT INTO intelligence_pqsb_state
        (chain, network, start_height, indexed_tip_height, indexed_tip_hash, observed_tip_height, observed_tip_hash, reorg_count, gap_note, last_error, rules_revision, last_synced_at)
        VALUES (?, ?, ?, NULL, NULL, ?, ?, 0, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          observed_tip_height = VALUES(observed_tip_height),
          observed_tip_hash = VALUES(observed_tip_hash),
          gap_note = VALUES(gap_note),
          last_error = VALUES(last_error),
          last_synced_at = VALUES(last_synced_at)`,
      [
        chain,
        network,
        PQSB_MAINNET_START_HEIGHT,
        observedTipHeight,
        observedTipHash,
        gapNote,
        lastError,
        PQSB_RULES_REVISION,
        now,
      ]
    );
  }

  /** @asyncUnsafe */
  async queryFeed(
    chain: string,
    network: string,
    query: PqsbFeedQuery
  ): Promise<{ items: PqsbFeedItem[]; nextCursor: string | null }> {
    await this.ensureSchema();
    const where: string[] = ['chain = ?', 'network = ?'];
    const params: any[] = [chain, network];

    if (query.includeUnknown) {
      where.push(`outcome IN ('recognized_spend', 'unknown_layout')`);
    } else {
      where.push(`outcome = 'recognized_spend'`);
    }
    if (query.layout) {
      where.push(`layout = ?`);
      params.push(query.layout);
    }
    if (query.cursor) {
      where.push(`(height < ? OR (height = ? AND txid < ?) OR (height = ? AND txid = ? AND vin < ?))`);
      params.push(
        query.cursor.h,
        query.cursor.h,
        query.cursor.t,
        query.cursor.h,
        query.cursor.t,
        query.cursor.v
      );
    }

    const fetchLimit = query.limit + 1;
    const [rows]: any = await DB.query(
      `SELECT * FROM intelligence_pqsb_events
       WHERE ${where.join(' AND ')}
       ORDER BY height DESC, txid DESC, vin DESC
       LIMIT ?`,
      [...params, fetchLimit]
    );

    const list = Array.isArray(rows) ? rows : [];
    const hasMore = list.length > query.limit;
    const slice = hasMore ? list.slice(0, query.limit) : list;
    const items = slice.map(rowToFeedItem);
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last ? encodePqsbCursor({ h: last.height, t: last.txid, v: last.vin }) : null;
    return { items, nextCursor };
  }

  /** @asyncUnsafe */
  async queryByTxid(
    chain: string,
    network: string,
    txid: string
  ): Promise<{
    spends: PqsbFeedItem[];
    fundingLinks: PqsbTxFundingLink[];
    unknownCandidatesExcluded: number;
  }> {
    await this.ensureSchema();
    const normalized = txid.toLowerCase();
    const [spendRows]: any = await DB.query(
      `SELECT * FROM intelligence_pqsb_events
       WHERE chain = ? AND network = ? AND txid = ?
       ORDER BY vin ASC`,
      [chain, network, normalized]
    );
    const [fundingRows]: any = await DB.query(
      `SELECT * FROM intelligence_pqsb_events
       WHERE chain = ? AND network = ? AND funding_txid = ? AND outcome = 'recognized_spend'
       ORDER BY funding_vout ASC, height DESC, txid ASC, vin ASC`,
      [chain, network, normalized]
    );

    const allTxEvents = (Array.isArray(spendRows) ? spendRows : []).map(rowToFeedItem);
    const spends = allTxEvents.filter((e) => e.outcome === 'recognized_spend');
    const unknownCandidatesExcluded = allTxEvents.filter((e) => e.outcome === 'unknown_layout').length;

    const fundingLinks: PqsbTxFundingLink[] = (Array.isArray(fundingRows) ? fundingRows : [])
      .map(rowToFeedItem)
      .filter((e) => e.layout !== null)
      .map((e) => ({
        vout: e.funding.vout,
        spendTxid: e.txid,
        spendVin: e.vin,
        spendHeight: e.height,
        spendBlockHash: e.blockHash,
        spendBlockTime: e.blockTime,
        valueSats: e.inputValueSats,
        layout: e.layout!,
        layoutTitle: e.layoutTitle || e.layout!,
        attributedEstimate: e.attributedEstimate,
      }));

    return { spends, fundingLinks, unknownCandidatesExcluded };
  }

  /** @asyncUnsafe */
  async getSummary(chain: string, network: string): Promise<PqsbFeedSummary> {
    await this.ensureSchema();
    const [aggRows]: any = await DB.query(
      `SELECT
         SUM(CASE WHEN outcome = 'recognized_spend' THEN 1 ELSE 0 END) AS recognized_inputs,
         COUNT(DISTINCT CASE WHEN outcome = 'recognized_spend' THEN txid ELSE NULL END) AS recognized_txs,
         COALESCE(SUM(CASE WHEN outcome = 'recognized_spend' THEN input_value_sats ELSE 0 END), 0) AS recognized_value_sats,
         SUM(CASE WHEN outcome = 'unknown_layout' THEN 1 ELSE 0 END) AS unknown_candidates
       FROM intelligence_pqsb_events
       WHERE chain = ? AND network = ?`,
      [chain, network]
    );
    const [layoutRows]: any = await DB.query(
      `SELECT layout, COUNT(*) AS cnt
       FROM intelligence_pqsb_events
       WHERE chain = ? AND network = ? AND outcome = 'recognized_spend' AND layout IS NOT NULL
       GROUP BY layout`,
      [chain, network]
    );

    const agg = Array.isArray(aggRows) && aggRows.length ? aggRows[0] : {};
    const byLayout: Record<string, number> = {};
    for (const row of Array.isArray(layoutRows) ? layoutRows : []) {
      byLayout[String(row.layout)] = Number(row.cnt || 0);
    }
    return {
      recognizedSpendInputs: Number(agg.recognized_inputs || 0),
      recognizedSpendTransactions: Number(agg.recognized_txs || 0),
      recognizedInputValueSats: String(agg.recognized_value_sats ?? '0'),
      byLayout,
      unknownSegwitCandidatesExcluded: Number(agg.unknown_candidates || 0),
    };
  }
}

/** In-memory storage adapter for deterministic restart, replay, reorg, and API unit tests. */
export class InMemoryPqsbStorage implements PqsbStorage {
  private blocks = new Map<number, StoredPqsbBlock>();
  private events = new Map<string, PqsbFeedItem>();
  private state: StoredPqsbState | null = null;

  async ensureSchema(): Promise<void> {
    return;
  }

  async getState(): Promise<StoredPqsbState | null> {
    return this.state ? { ...this.state } : null;
  }

  async getBlock(_chain: string, _network: string, height: number): Promise<StoredPqsbBlock | null> {
    const b = this.blocks.get(height);
    return b ? { ...b } : null;
  }

  async commitBlock(
    _chain: string,
    _network: string,
    block: StoredPqsbBlock,
    events: readonly PqsbFeedItem[],
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void> {
    this.blocks.set(block.height, { ...block });
    for (const [k, ev] of this.events.entries()) {
      if (ev.height === block.height) {
        this.events.delete(k);
      }
    }
    for (const ev of events) {
      this.events.set(ev.eventKey, ev);
    }
    this.state = {
      startHeight: this.state?.startHeight ?? PQSB_MAINNET_START_HEIGHT,
      indexedTipHeight: block.height,
      indexedTipHash: block.blockHash,
      observedTipHeight,
      observedTipHash,
      reorgCount: this.state?.reorgCount ?? 0,
      gapNote: null,
      lastError: null,
      rulesRevision: block.rulesRevision,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  async rollbackFromHeight(
    _chain: string,
    _network: string,
    fromHeight: number,
    newTipHeight: number | null,
    newTipHash: string | null,
    observedTipHeight: number,
    observedTipHash: string
  ): Promise<void> {
    for (const h of [...this.blocks.keys()]) {
      if (h >= fromHeight) {
        this.blocks.delete(h);
      }
    }
    for (const [k, ev] of this.events.entries()) {
      if (ev.height >= fromHeight) {
        this.events.delete(k);
      }
    }
    this.state = {
      startHeight: this.state?.startHeight ?? PQSB_MAINNET_START_HEIGHT,
      indexedTipHeight: newTipHeight,
      indexedTipHash: newTipHash,
      observedTipHeight,
      observedTipHash,
      reorgCount: (this.state?.reorgCount ?? 0) + 1,
      gapNote: null,
      lastError: null,
      rulesRevision: PQSB_RULES_REVISION,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  async updateObservedTip(
    _chain: string,
    _network: string,
    observedTipHeight: number,
    observedTipHash: string,
    gapNote: string | null,
    lastError: string | null
  ): Promise<void> {
    this.state = {
      startHeight: this.state?.startHeight ?? PQSB_MAINNET_START_HEIGHT,
      indexedTipHeight: this.state?.indexedTipHeight ?? null,
      indexedTipHash: this.state?.indexedTipHash ?? null,
      observedTipHeight,
      observedTipHash,
      reorgCount: this.state?.reorgCount ?? 0,
      gapNote,
      lastError,
      rulesRevision: PQSB_RULES_REVISION,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  async queryFeed(
    _chain: string,
    _network: string,
    query: PqsbFeedQuery
  ): Promise<{ items: PqsbFeedItem[]; nextCursor: string | null }> {
    let rows = [...this.events.values()].filter((e) =>
      query.includeUnknown
        ? e.outcome === 'recognized_spend' || e.outcome === 'unknown_layout'
        : e.outcome === 'recognized_spend'
    );
    if (query.layout) {
      rows = rows.filter((e) => e.layout === query.layout);
    }
    rows.sort((a, b) => {
      if (b.height !== a.height) return b.height - a.height;
      if (b.txid !== a.txid) return b.txid.localeCompare(a.txid);
      return b.vin - a.vin;
    });
    if (query.cursor) {
      const c = query.cursor;
      rows = rows.filter(
        (e) =>
          e.height < c.h ||
          (e.height === c.h && e.txid < c.t) ||
          (e.height === c.h && e.txid === c.t && e.vin < c.v)
      );
    }
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last ? encodePqsbCursor({ h: last.height, t: last.txid, v: last.vin }) : null;
    return { items, nextCursor };
  }

  async queryByTxid(
    _chain: string,
    _network: string,
    txid: string
  ): Promise<{
    spends: PqsbFeedItem[];
    fundingLinks: PqsbTxFundingLink[];
    unknownCandidatesExcluded: number;
  }> {
    const normalized = txid.toLowerCase();
    const all = [...this.events.values()];
    const spends = all
      .filter((e) => e.txid === normalized && e.outcome === 'recognized_spend')
      .sort((a, b) => a.vin - b.vin);
    const unknownCandidatesExcluded = all.filter(
      (e) => e.txid === normalized && e.outcome === 'unknown_layout'
    ).length;
    const fundingLinks: PqsbTxFundingLink[] = all
      .filter((e) => e.funding.txid === normalized && e.outcome === 'recognized_spend' && e.layout !== null)
      .sort((a, b) => a.funding.vout - b.funding.vout)
      .map((e) => ({
        vout: e.funding.vout,
        spendTxid: e.txid,
        spendVin: e.vin,
        spendHeight: e.height,
        spendBlockHash: e.blockHash,
        spendBlockTime: e.blockTime,
        valueSats: e.inputValueSats,
        layout: e.layout!,
        layoutTitle: e.layoutTitle || e.layout!,
        attributedEstimate: e.attributedEstimate,
      }));
    return { spends, fundingLinks, unknownCandidatesExcluded };
  }

  async getSummary(): Promise<PqsbFeedSummary> {
    const all = [...this.events.values()];
    const recognized = all.filter((e) => e.outcome === 'recognized_spend');
    const txids = new Set(recognized.map((e) => e.txid));
    let valueSum = 0n;
    const byLayout: Record<string, number> = {};
    for (const e of recognized) {
      valueSum += BigInt(e.inputValueSats);
      if (e.layout) {
        byLayout[e.layout] = (byLayout[e.layout] || 0) + 1;
      }
    }
    return {
      recognizedSpendInputs: recognized.length,
      recognizedSpendTransactions: txids.size,
      recognizedInputValueSats: valueSum.toString(),
      byLayout,
      unknownSegwitCandidatesExcluded: all.filter((e) => e.outcome === 'unknown_layout').length,
    };
  }
}
