import bitcoinApi, { bitcoinCoreApi } from '../api/bitcoin/bitcoin-api-factory';
import { BlockExtended, BlockExtension, BlockPrice, EffectiveFeeStats } from '../mempool.interfaces';
import DB from '../database';
import logger from '../logger';
import { Common } from '../api/common';
import PoolsRepository from './PoolsRepository';
import HashratesRepository from './HashratesRepository';
import CpfpRepository from './CpfpRepository';
import { RowDataPacket } from 'mysql2';
import BlocksSummariesRepository from './BlocksSummariesRepository';
import DifficultyAdjustmentsRepository from './DifficultyAdjustmentsRepository';
import bitcoinClient from '../api/bitcoin/bitcoin-client';
import config from '../config';
import chainTips from '../api/chain-tips';
import blocks from '../api/blocks';
import BlocksAuditsRepository from './BlocksAuditsRepository';
import transactionUtils from '../api/transaction-utils';
import { parseDATUMTemplateCreator } from '../utils/bitcoin-script';
import poolsUpdater from '../tasks/pools-updater';

interface DatabaseBlock {
  index_version: number;
  id: string;
  height: number;
  version: number;
  timestamp: number;
  bits: number;
  nonce: number;
  difficulty: number;
  merkle_root: string;
  tx_count: number;
  size: number;
  weight: number;
  previousblockhash: string;
  mediantime: number;
  totalFees: number;
  medianFee: number;
  feeRange: string;
  reward: number;
  poolId: number;
  poolName: string;
  poolSlug: string;
  avgFee: number;
  avgFeeRate: number;
  coinbaseRaw: string;
  coinbaseAddress: string;
  coinbaseAddresses: string;
  coinbaseSignature: string;
  coinbaseSignatureAscii: string;
  avgTxSize: number;
  totalInputs: number;
  totalOutputs: number;
  totalOutputAmt: number;
  medianFeeAmt: number;
  feePercentiles: string;
  segwitTotalTxs: number;
  segwitTotalSize: number;
  segwitTotalWeight: number;
  header: string;
  utxoSetChange: number;
  utxoSetSize: number;
  totalInputAmt: number;
  firstSeen: string; // UNIX_TIMESTAMP() returns a string when applied to datetime(6)
  stale: boolean;
}

const BLOCK_DB_FIELDS = `
  blocks.index_version AS indexVersion,
  blocks.hash AS id,
  blocks.height,
  blocks.version,
  UNIX_TIMESTAMP(blocks.blockTimestamp) AS timestamp,
  blocks.bits,
  blocks.nonce,
  blocks.difficulty,
  blocks.merkle_root,
  blocks.tx_count,
  blocks.size,
  blocks.weight,
  blocks.previous_block_hash AS previousblockhash,
  UNIX_TIMESTAMP(blocks.median_timestamp) AS mediantime,
  blocks.fees AS totalFees,
  blocks.median_fee AS medianFee,
  blocks.fee_span AS feeRange,
  blocks.reward,
  pools.unique_id AS poolId,
  pools.name AS poolName,
  pools.slug AS poolSlug,
  blocks.avg_fee AS avgFee,
  blocks.avg_fee_rate AS avgFeeRate,
  blocks.coinbase_raw AS coinbaseRaw,
  blocks.coinbase_address AS coinbaseAddress,
  blocks.coinbase_addresses AS coinbaseAddresses,
  blocks.coinbase_signature AS coinbaseSignature,
  blocks.coinbase_signature_ascii AS coinbaseSignatureAscii,
  blocks.avg_tx_size AS avgTxSize,
  blocks.total_inputs AS totalInputs,
  blocks.total_outputs AS totalOutputs,
  blocks.total_output_amt AS totalOutputAmt,
  blocks.median_fee_amt AS medianFeeAmt,
  blocks.fee_percentiles AS feePercentiles,
  blocks.segwit_total_txs AS segwitTotalTxs,
  blocks.segwit_total_size AS segwitTotalSize,
  blocks.segwit_total_weight AS segwitTotalWeight,
  blocks.header,
  blocks.utxoset_change AS utxoSetChange,
  blocks.utxoset_size AS utxoSetSize,
  blocks.total_input_amt AS totalInputAmt,
  UNIX_TIMESTAMP(blocks.first_seen) AS firstSeen,
  blocks.stale
`;

class BlocksRepository {
  static version = 1;
  private static readonly TOTAL_BLOCK_COUNT_TTL_MS = 60_000;
  private totalBlockCountCache: { value: number; expiresAt: number } | null = null;
  private totalBlockCountInflight: Promise<number> | null = null;

  public invalidateBlockCountCache(): void {
    this.totalBlockCountCache = null;
  }

  /**
   * Save indexed block data in the database
   * @asyncSafe
   */
  public async $saveBlockInDatabase(block: BlockExtended) {
    const truncatedCoinbaseSignature = block?.extras?.coinbaseSignature?.substring(0, 500);
    const truncatedCoinbaseSignatureAscii = block?.extras?.coinbaseSignatureAscii?.substring(0, 500);

    try {
      const query = `INSERT INTO blocks(
        height,             hash,                     blockTimestamp,    size,
        weight,             tx_count,                 coinbase_raw,      difficulty,
        pool_id,            fees,                     fee_span,          median_fee,
        reward,             version,                  bits,              nonce,
        merkle_root,        previous_block_hash,      avg_fee,           avg_fee_rate,
        median_timestamp,   header,                   coinbase_address,  coinbase_addresses,
        coinbase_signature, utxoset_size,             utxoset_change,    avg_tx_size,
        total_inputs,       total_outputs,            total_input_amt,   total_output_amt,
        fee_percentiles,    segwit_total_txs,         segwit_total_size, segwit_total_weight,
        median_fee_amt,     coinbase_signature_ascii, definition_hash,   index_version,
        stale,              first_seen
      ) VALUE (
        ?, ?, FROM_UNIXTIME(?), ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        FROM_UNIXTIME(?), ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, FROM_UNIXTIME(?)
      )`;

      const poolDbId = await PoolsRepository.$getPoolByUniqueId(block.extras.pool.id);
      if (!poolDbId) {
        throw Error(`Could not find a mining pool with the unique_id = ${block.extras.pool.id}. This error should never be printed.`);
      }

      const params: any[] = [
        block.height,
        block.id,
        block.timestamp,
        block.size,
        block.weight,
        block.tx_count,
        block.extras.coinbaseRaw,
        block.difficulty,
        poolDbId.id,
        block.extras.totalFees,
        JSON.stringify(block.extras.feeRange),
        block.extras.medianFee,
        block.extras.reward,
        block.version,
        block.bits,
        block.nonce,
        block.merkle_root,
        block.previousblockhash,
        block.extras.avgFee,
        block.extras.avgFeeRate,
        block.mediantime,
        block.extras.header,
        block.extras.coinbaseAddress,
        block.extras.coinbaseAddresses ? JSON.stringify(block.extras.coinbaseAddresses) : null,
        truncatedCoinbaseSignature,
        block.extras.utxoSetSize,
        block.extras.utxoSetChange,
        block.extras.avgTxSize,
        block.extras.totalInputs,
        block.extras.totalOutputs,
        block.extras.totalInputAmt,
        block.extras.totalOutputAmt,
        block.extras.feePercentiles ? JSON.stringify(block.extras.feePercentiles) : null,
        block.extras.segwitTotalTxs,
        block.extras.segwitTotalSize,
        block.extras.segwitTotalWeight,
        block.extras.medianFeeAmt,
        truncatedCoinbaseSignatureAscii,
        poolsUpdater.currentSha,
        BlocksRepository.version,
        (block.stale ? 1 : 0),
        block.extras.firstSeen === null ? 1 : block.extras.firstSeen // Sentinel value 1 indicates that we could not find first seen time
      ];

      await DB.query(query, params);
      this.invalidateBlockCountCache();
    } catch (e: any) {
      if (e.errno === 1062) { // ER_DUP_ENTRY - This scenario is possible upon node backend restart or if a stale block is reconnected
        if (!block.stale) {
          logger.debug(`$saveBlockInDatabase() - Block ${block.height} has already been indexed, setting as canonical`, logger.tags.mining);
          try {
            await this.$setCanonicalBlockAtHeight(block.id, block.height);
          } catch (e: any) {
            logger.err(`Cannot set canonical block at height ${block.height}. Reason: ` + (e instanceof Error ? e.message : e));
          }
        } else {
          logger.debug(`$saveBlockInDatabase() - Block ${block.height} has already been indexed, ignoring`, logger.tags.mining);
        }
      } else {
        logger.err('Cannot save indexed block into db. Reason: ' + (e instanceof Error ? e.message : e), logger.tags.mining);
        throw e;
      }
    }
  }

  /**
   * Save newly indexed data from core coinstatsindex
   *
   * @param utxoSetSize
   * @param totalInputAmt
   * @asyncSafe
   */
  public async $updateCoinStatsIndexData(blockHash: string, utxoSetSize: number,
    totalInputAmt: number
  ) : Promise<void> {
    try {
      const query = `
        UPDATE blocks
        SET utxoset_size = ?, total_input_amt = ?
        WHERE hash = ?
      `;
      const params: any[] = [
        utxoSetSize,
        totalInputAmt,
        blockHash
      ];
      await DB.query(query, params);
    } catch (e: any) {
      logger.err('Cannot update indexed block coinstatsindex. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Update missing fee amounts fields
   *
   * @param blockHash
   * @param feeAmtPercentiles
   * @param medianFeeAmt
   * @asyncSafe
   */
  public async $updateFeeAmounts(blockHash: string, feeAmtPercentiles, medianFeeAmt) : Promise<void> {
    try {
      const query = `
        UPDATE blocks
        SET fee_percentiles = ?, median_fee_amt = ?
        WHERE hash = ?
      `;
      const params: any[] = [
        JSON.stringify(feeAmtPercentiles),
        medianFeeAmt,
        blockHash
      ];
      await DB.query(query, params);
    } catch (e: any) {
      logger.err(`Cannot update fee amounts for block ${blockHash}. Reason: ' + ${e instanceof Error ? e.message : e}`);
      throw e;
    }
  }

  /**
   * Get all block height that have not been indexed between [startHeight, endHeight]
   * @asyncSafe
   */
  public async $getMissingBlocksBetweenHeights(startHeight: number, endHeight: number): Promise<number[]> {
    // Ensure startHeight is the lower value and endHeight is the higher value
    const minHeight = Math.min(startHeight, endHeight);
    const maxHeight = Math.max(startHeight, endHeight);

    if (minHeight === maxHeight) {
      return [];
    }

    try {
      const [rows]: any[] = await DB.query(`
        SELECT height
        FROM blocks
        WHERE height >= ? AND height <= ? AND stale = 0
        ORDER BY height ASC;
      `, [minHeight, maxHeight]);

      const indexedBlockHeights: number[] = [];
      rows.forEach((row: any) => { indexedBlockHeights.push(row.height); });
      const seekedBlocks: number[] = Array.from(Array(maxHeight - minHeight + 1).keys(), n => n + minHeight);
      const missingBlocksHeights = seekedBlocks.filter(x => indexedBlockHeights.indexOf(x) === -1);

      return missingBlocksHeights;
    } catch (e) {
      logger.err('Cannot retrieve blocks list to index. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get empty blocks for one or all pools
   * @asyncSafe
   */
  public async $countEmptyBlocks(poolId: number | null, interval: string | null = null): Promise<any> {
    interval = Common.getSqlInterval(interval);

    const params: any[] = [];
    let query = `SELECT COUNT(*) as count, pools.id as poolId
      FROM blocks
      JOIN pools on pools.id = blocks.pool_id
      WHERE tx_count = 1 AND stale = 0`;

    if (poolId) {
      query += ` AND pool_id = ?`;
      params.push(poolId);
    }

    if (interval) {
      query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
    }

    query += ` GROUP by pools.id`;

    try {
      const [rows] = await DB.query(query, params);
      return rows;
    } catch (e) {
      logger.err('Cannot count empty blocks. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Return most recent block height
   * @asyncSafe
   */
  public async $mostRecentBlockHeight(): Promise<number> {
    try {
      const [row] = await DB.query('SELECT MAX(height) as maxHeight from blocks');
      return row[0]['maxHeight'];
    } catch (e) {
      logger.err(`Cannot count blocks for this pool (using offset). Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get blocks count for a period
   * @asyncSafe
   */
  public async $blockCount(poolId: number | null, interval: string | null = null): Promise<number> {
    interval = Common.getSqlInterval(interval);

    if (poolId === null && interval === null) {
      const now = Date.now();
      if (this.totalBlockCountCache && this.totalBlockCountCache.expiresAt > now) {
        return this.totalBlockCountCache.value;
      }
      if (this.totalBlockCountInflight) {
        return this.totalBlockCountInflight;
      }
      const pending = (/** @asyncUnsafe */ async (): Promise<number> => {
        const [rows] = await DB.query('SELECT COUNT(*) as blockCount FROM blocks WHERE stale = 0');
        const value = Number(rows[0]?.blockCount ?? 0);
        this.totalBlockCountCache = {
          value,
          expiresAt: Date.now() + BlocksRepository.TOTAL_BLOCK_COUNT_TTL_MS,
        };
        return value;
      })().finally(() => {
        this.totalBlockCountInflight = null;
      });
      this.totalBlockCountInflight = pending;
      try {
        return await pending;
      } catch (e) {
        logger.err(`Cannot count blocks for this pool (using offset). Reason: ` + (e instanceof Error ? e.message : e));
        throw e;
      }
    }

    const params: any[] = [];
    let query = `SELECT COUNT(*) as blockCount
      FROM blocks
      WHERE stale = 0`;

    if (poolId) {
      query += ` AND pool_id = ?`;
      params.push(poolId);
    }

    if (interval) {
      query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
    }

    try {
      const [rows] = await DB.query(query, params);
      return <number>rows[0].blockCount;
    } catch (e) {
      logger.err(`Cannot count blocks for this pool (using offset). Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get blocks count between two dates
   * @param poolId
   * @param from - The oldest timestamp
   * @param to - The newest timestamp
   * @returns
   * @asyncSafe
   */
  public async $blockCountBetweenTimestamp(poolId: number | null, from: number, to: number): Promise<number> {
    const params: any[] = [];
    let query = `SELECT
      count(height) as blockCount,
      max(height) as lastBlockHeight
      FROM blocks
      WHERE stale = 0`;

    if (poolId) {
      query += ` AND pool_id = ?`;
      params.push(poolId);
    }

    query += ` AND blockTimestamp BETWEEN FROM_UNIXTIME('${from}') AND FROM_UNIXTIME('${to}')`;

    try {
      const [rows] = await DB.query(query, params);
      return <number>rows[0];
    } catch (e) {
      logger.err(`Cannot count blocks for this pool (using timestamps). Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get blocks count for a period
   * @asyncSafe
   */
   public async $blockCountBetweenHeight(startHeight: number, endHeight: number): Promise<number> {
    const params: any[] = [];
    const query = `SELECT count(height) as blockCount
      FROM blocks
      WHERE height <= ${startHeight} AND height >= ${endHeight} AND stale = 0`;

    try {
      const [rows] = await DB.query(query, params);
      return <number>rows[0].blockCount;
    } catch (e) {
      logger.err(`Cannot count blocks for this pool (using offset). Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get average block health for all blocks for a single pool
   * @asyncSafe
   */
  public async $getAvgBlockHealthPerPoolId(poolId: number): Promise<number | null> {
    const params: any[] = [];
    const query = `
      SELECT AVG(blocks_audits.match_rate) AS avg_match_rate
      FROM blocks
      JOIN blocks_audits ON blocks.height = blocks_audits.height
      WHERE blocks.pool_id = ? AND stale = 0
    `;
    params.push(poolId);

    try {
      const [rows] = await DB.query(query, params);
      if (!rows[0] || rows[0].avg_match_rate == null) {
        return null;
      }
      return Math.round(rows[0].avg_match_rate * 100) / 100;
    } catch (e) {
      logger.err(`Cannot get average block health for pool id ${poolId}. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get total block count and total reward for a single pool in one scan
   * @asyncSafe
   */
  public async $getPoolBlockCountAndReward(poolId: number): Promise<{ blockCount: number; totalReward: number }> {
    const query = `
      SELECT COUNT(*) as blockCount, COALESCE(SUM(reward), 0) as totalReward
      FROM blocks
      WHERE blocks.pool_id = ? AND stale = 0
    `;
    try {
      const [rows]: any = await DB.query(query, [poolId]);
      return {
        blockCount: Number(rows?.[0]?.blockCount ?? 0),
        totalReward: Number(rows?.[0]?.totalReward ?? 0),
      };
    } catch (e) {
      logger.err(`Cannot get block count and reward for pool id ${poolId}. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get average block health for all blocks for a single pool
   * @asyncSafe
   */
  public async $getTotalRewardForPoolId(poolId: number): Promise<number> {
    const params: any[] = [];
    const query = `
      SELECT sum(reward) as total_reward
      FROM blocks
      WHERE blocks.pool_id = ? AND stale = 0
    `;
    params.push(poolId);

    try {
      const [rows] = await DB.query(query, params);
      if (!rows[0] || !rows[0].total_reward) {
        return 0;
      }
      return rows[0].total_reward;
    } catch (e) {
      logger.err(`Cannot get total reward for pool id ${poolId}. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the oldest indexed block
   * @asyncSafe
   */
  public async $oldestBlockTimestamp(): Promise<number> {
    const query = `SELECT UNIX_TIMESTAMP(blockTimestamp) as blockTimestamp
      FROM blocks
      WHERE stale = 0
      ORDER BY height
      LIMIT 1;`;

    try {
      const [rows]: any[] = await DB.query(query);

      if (rows.length <= 0) {
        return -1;
      }

      return <number>rows[0].blockTimestamp;
    } catch (e) {
      logger.err('Cannot get oldest indexed block timestamp. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get blocks mined by a specific mining pool
   * @asyncSafe
   */
  public async $getBlocksByPool(slug: string, startHeight?: number): Promise<BlockExtended[]> {
    const pool = await PoolsRepository.$getPool(slug);
    if (!pool) {
      throw new Error('This mining pool does not exist');
    }

    const params: any[] = [];
    let query = `
      SELECT ${BLOCK_DB_FIELDS}
      FROM blocks
      JOIN pools ON blocks.pool_id = pools.id
      WHERE pool_id = ? AND stale = 0`;
    params.push(pool.id);

    if (startHeight !== undefined) {
      query += ` AND height < ?`;
      params.push(startHeight);
    }

    query += ` ORDER BY height DESC
      LIMIT 100`;

    try {
      const [rows]: any[] = await DB.query(query, params);

      const blocks: BlockExtended[] = [];
      for (const block of rows) {
        blocks.push(await this.formatDbBlockIntoExtendedBlock(block as DatabaseBlock));
      }

      return blocks;
    } catch (e) {
      logger.err('Cannot get blocks for this pool. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get one block by height
   * @asyncSafe
   */
  public async $getBlockByHeight(height: number): Promise<BlockExtended | null> {
    try {
      const [rows]: any[] = await DB.query(`
        SELECT ${BLOCK_DB_FIELDS}
        FROM blocks
        JOIN pools ON blocks.pool_id = pools.id
        WHERE blocks.height = ? AND stale = 0`,
        [height]
      );

      if (rows.length <= 0) {
        return null;
      }

      return await this.formatDbBlockIntoExtendedBlock(rows[0] as DatabaseBlock);
    } catch (e) {
      logger.err(`Cannot get indexed block ${height}. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get one block by hash
   */
  public async $getBlockByHash(hash: string): Promise<BlockExtended | null> {
    try {
      const [rows]: any[] = await DB.query(`
        SELECT ${BLOCK_DB_FIELDS}
        FROM blocks
        JOIN pools ON blocks.pool_id = pools.id
        WHERE blocks.hash = ?`,
        [hash]
      );

      if (rows.length <= 0) {
        return null;
      }

      return await this.formatDbBlockIntoExtendedBlock(rows[0] as DatabaseBlock);
    } catch (e) {
      logger.err(`Cannot get indexed block ${hash}. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Return blocks difficulty
   * @asyncSafe
   */
  public async $getBlocksDifficulty(): Promise<object[]> {
    try {
      const [rows]: any[] = await DB.query(`SELECT UNIX_TIMESTAMP(blockTimestamp) as time, height, difficulty, bits FROM blocks WHERE stale = 0 ORDER BY height ASC`);
      return rows;
    } catch (e) {
      logger.err('Cannot get blocks difficulty list from the db. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the first block at or directly after a given timestamp
   * @param timestamp number unix time in seconds
   * @returns The height and timestamp of a block (timestamp might vary from given timestamp)
   * @asyncSafe
   */
  public async $getBlockHeightFromTimestamp(
    timestamp: number,
  ): Promise<{ height: number; hash: string; timestamp: number }> {
    try {
      // Get first block at or after the given timestamp
      const query = `SELECT height, hash, blockTimestamp as timestamp FROM blocks
        WHERE blockTimestamp <= FROM_UNIXTIME(?) AND stale = 0
        ORDER BY blockTimestamp DESC
        LIMIT 1`;
      const params = [timestamp];
      const [rows]: any[][] = await DB.query(query, params);
      if (rows.length === 0) {
        throw new Error(`No block was found before timestamp ${timestamp}`);
      }

      return rows[0];
    } catch (e) {
      logger.err(
        'Cannot get block height from timestamp from the db. Reason: ' +
          (e instanceof Error ? e.message : e),
      );
      throw e;
    }
  }

  /**
   * Get general block stats
   * @asyncSafe
   */
  public async $getBlockStats(blockCount: number): Promise<any> {
    if (!Number.isSafeInteger(blockCount) || blockCount < 1) {
      throw new RangeError('blockCount must be a positive integer');
    }
    try {
      const query = `
        SELECT
          MIN(height) as startBlock,
          MAX(height) as endBlock,
          COUNT(*) as blockCount,
          SUM(reward) as totalReward,
          SUM(fees) as totalFee,
          SUM(tx_count) as totalTx
        FROM
          (SELECT height, reward, fees, tx_count FROM blocks
          WHERE stale = 0
          ORDER BY height DESC
          LIMIT ?) as sub`;

      const [rows]: any = await DB.query(query, [blockCount]);
      const row = rows?.[0];
      if (!row || !row.blockCount) {
        return row;
      }
      const startBlock = Number(row.startBlock);
      const endBlock = Number(row.endBlock);
      const actualCount = Number(row.blockCount);
      const expectedSpan = endBlock - startBlock + 1;
      if (expectedSpan > actualCount) {
        // The blocks table has a historical gap (for example block 0 plus a recent
        // indexed tail). Re-query strictly over the contiguous tail from tip so
        // startBlock is never fabricated as 0 over a sparse window.
        const contiguousQuery = `
          SELECT height, reward, fees, tx_count
          FROM blocks
          WHERE stale = 0
          ORDER BY height DESC
          LIMIT ?`;
        const [ordered]: any = await DB.query(contiguousQuery, [blockCount]);
        if (Array.isArray(ordered) && ordered.length > 0) {
          let prevHeight = Number(ordered[0].height);
          let contiguousStart = prevHeight;
          let contiguousCount = 0;
          let totalReward = 0;
          let totalFee = 0;
          let totalTx = 0;
          for (const item of ordered) {
            const h = Number(item.height);
            if (contiguousCount > 0 && h !== prevHeight - 1) {
              break;
            }
            contiguousStart = h;
            prevHeight = h;
            contiguousCount += 1;
            totalReward += Number(item.reward ?? 0);
            totalFee += Number(item.fees ?? 0);
            totalTx += Number(item.tx_count ?? 0);
          }
          return {
            startBlock: contiguousStart,
            endBlock: Number(ordered[0].height),
            totalReward,
            totalFee,
            totalTx,
            actualBlockCount: contiguousCount,
            requestedBlockCount: blockCount,
            contiguous: contiguousCount === blockCount,
          };
        }
      }
      return {
        ...row,
        actualBlockCount: actualCount,
        requestedBlockCount: blockCount,
        contiguous: expectedSpan === actualCount && actualCount === blockCount,
      };
    } catch (e) {
      logger.err('Cannot generate reward stats. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Check if the canonical chain of blocks is valid and fix it if needed
   * @asyncSafe
   */
  /* IMPLEMENTATION-HANDOFF [WP-BE-001]
   * Defect BE-001; coverage COV-BE-001.chain-validation, reorg, mining-history.
   * Current-source reproduction: backend-reproduce.cjs and
   * backend-reproduction-results.json, scenarios missing-tip,
   * stale-active-block and stale-lowest-indexed-block. A missing tip throws
   * before the RPC fallback; stale cleanup indexes blocksByHash by height;
   * both exceptions return true. The lowest retained height is not inspected.
   * Required invariant: success means the retained active chain was checked
   * against the same owned-node checkpoint and required cleanup completed.
   * 1. Read the pinned tip safely (blocksByHash[hash]?.height); validate its
   *    fetched identity/height, handle an empty database explicitly, and walk
   *    every retained height including the oldest indexed boundary. Preserve
   *    the earliest changed block object/hash for its cleanup timestamp.
   * 2. Distinguish valid, repaired-needs-reindex, and unavailable/failed.
   *    Propagate failures to blocks.$generateBlockDatabase and Indexer.$run
   *    so dependent summaries, hash rates, difficulty, CPFP and audits cannot
   *    claim completion after an incomplete validation. Keep retries bounded.
   * 3. Recheck the owned tip after traversal; if it moved, retry a bounded
   *    snapshot or report unavailable. Make partial active/stale updates and
   *    downstream invalidation resumable; do not delete unrelated history.
   * 4. Add focused repository tests for all three reproductions, RPC/DB
   *    failures, gaps, empty DB, fork depth beyond cache and retry after
   *    interruption. Run database integration with competing valid regtest
   *    branches, then Signet explorer/mining consumer regression. Assert
   *    cleanup bounds and persisted active hashes, not only returned booleans.
   * Dependencies: api/blocks.ts, indexer.ts, HashratesRepository,
   * DifficultyAdjustmentsRepository, CpfpRepository and mining API consumers.
   * Acceptance: no failure becomes a valid-chain result; repaired derived
   * data agrees with the accepted checkpoint after restart. See R-BTC-05/06
   * and R-BE-CORE in the handoff research register for node/network rules.
   * Rollback: stop affected index workers, retain the pre-repair DB snapshot,
   * restore compatible schema/data and reindex from the verified fork point.
   * This annotation is preparation only; executable behavior is unchanged.
   */
  /** @asyncUnsafe */
  public async $validateChain(): Promise<boolean> {
    const start = Date.now();
    const tip = await bitcoinCoreApi.$getBlockHashTip();
    const tipBlock = await bitcoinCoreApi.$getBlock(tip);
    if (tipBlock?.id !== tip || !Number.isSafeInteger(tipBlock.height) || tipBlock.height < 0) {
      throw new Error('Chain validation received an invalid tip checkpoint');
    }
    const [rows]: any[] = await DB.query(`SELECT height, hash, previous_block_hash,
      UNIX_TIMESTAMP(blockTimestamp) AS timestamp, stale FROM blocks ORDER BY height DESC`);
    if (!rows.length) return false;
    const byHash = new Map<string, any>(rows.map(block => [block.hash, block]));
    const byHeight = new Map<number, any[]>();
    for (const block of rows) {
      if (!Number.isSafeInteger(block.height) || block.height < 0) throw new Error('Invalid retained block height');
      byHeight.set(block.height, [...(byHeight.get(block.height) || []), block]);
    }
    let oldest = Infinity;
    for (const height of byHeight.keys()) oldest = Math.min(oldest, height);
    const configured = config.MEMPOOL.INDEXING_BLOCKS_AMOUNT;
    const lower = configured > 0 ? Math.max(oldest, tipBlock.height - configured + 1) : oldest;
    const changes: Array<{height: number; hash: string | null; timestamp: number}> = [];
    for (const [height, peers] of byHeight) {
      if (height > tipBlock.height && peers.some(peer => !peer.stale)) changes.push({height, hash: null, timestamp: peers[0].timestamp});
    }
    let hash = tip;
    let missing = false;
    for (let height = tipBlock.height; height >= lower; height--) {
      const block = byHash.get(hash);
      const peers = byHeight.get(height) || [];
      if (block && block.height !== height) throw new Error('Retained block does not match its expected height');
      if (!block) missing = true;
      if (peers.some(peer => !!peer.stale !== (peer.hash !== hash))) {
        const timestamp = block?.timestamp ?? peers[0]?.timestamp;
        if (!Number.isFinite(timestamp)) throw new Error('Missing divergence timestamp');
        changes.push({height, hash: block ? hash : null, timestamp});
      }
      if (height > lower) hash = block?.previous_block_hash || await bitcoinCoreApi.$getBlockHash(height - 1);
    }
    // No mutations until the checkpoint has survived the entire traversal.
    if (await bitcoinCoreApi.$getBlockHashTip() !== tip) throw new Error('Chain tip changed during validation; retry');
    if (changes.length) {
      const earliest = changes.reduce((a, b) => a.height < b.height ? a : b);
      // Invalidate derived data before updates, so interruption cannot preserve stale summaries.
      await DB.query('DELETE FROM hashrates WHERE hashrate_timestamp >= FROM_UNIXTIME(?)', [earliest.timestamp - 604800]);
      await HashratesRepository.$deleteHashratesFromTimestamp(earliest.timestamp - 604800);
      await DifficultyAdjustmentsRepository.$deleteAdjustementsFromHeight(earliest.height);
      await CpfpRepository.$deleteClustersFrom(earliest.height);
      for (const change of changes) await this.$setCanonicalBlockAtHeight(change.hash, change.height);
      return false;
    }
    logger.debug(`Validated retained chain at height ${tipBlock.height} in ${Date.now() - start} ms`);
    return !missing;
  }
  /**
   * Get the historical averaged block fees
   * @asyncSafe
   */
  public async $getHistoricalBlockFees(div: number, interval: string | null, timespan?: {from: number, to: number}): Promise<any> {
    try {
      let query = `SELECT
        CAST(AVG(blocks.height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        CAST(AVG(fees) as INT) as avgFees,
        prices.USD
        FROM blocks
        LEFT JOIN blocks_prices on blocks_prices.height = blocks.height
        LEFT JOIN prices on prices.id = blocks_prices.price_id
        WHERE stale = 0
      `;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      } else if (timespan) {
        query += ` AND blockTimestamp BETWEEN FROM_UNIXTIME(${timespan.from}) AND FROM_UNIXTIME(${timespan.to})`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      return rows;
    } catch (e) {
      logger.err('Cannot generate block fees history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the historical averaged block rewards
   * @asyncSafe
   */
  public async $getHistoricalBlockRewards(div: number, interval: string | null): Promise<any> {
    try {
      let query = `SELECT
        CAST(AVG(blocks.height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        CAST(AVG(reward) as INT) as avgRewards,
        prices.USD
        FROM blocks
        LEFT JOIN blocks_prices on blocks_prices.height = blocks.height
        LEFT JOIN prices on prices.id = blocks_prices.price_id
        WHERE stale = 0
      `;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      return rows;
    } catch (e) {
      logger.err('Cannot generate block rewards history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the historical averaged block fee rate percentiles
   * @asyncSafe
   */
   public async $getHistoricalBlockFeeRates(div: number, interval: string | null): Promise<any> {
    try {
      let query = `SELECT
        CAST(AVG(height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[0]') AS DOUBLE)), 4) as avgFee_0,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[1]') AS DOUBLE)), 4) as avgFee_10,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[2]') AS DOUBLE)), 4) as avgFee_25,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[3]') AS DOUBLE)), 4) as avgFee_50,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[4]') AS DOUBLE)), 4) as avgFee_75,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[5]') AS DOUBLE)), 4) as avgFee_90,
        ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[6]') AS DOUBLE)), 4) as avgFee_100
      FROM blocks
      WHERE stale = 0`;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      return rows;
    } catch (e) {
      logger.err('Cannot generate block fee rates history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the historical averaged block sizes and weights in a single table scan
   * @asyncSafe
   */
  public async $getHistoricalBlockSizesAndWeights(div: number, interval: string | null): Promise<{ sizes: any[]; weights: any[] }> {
    try {
      let query = `SELECT
        CAST(AVG(height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        CAST(AVG(size) as INT) as avgSize,
        CAST(AVG(weight) as INT) as avgWeight
      FROM blocks
      WHERE stale = 0`;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      const sizes = rows.map((row: any) => ({
        avgHeight: row.avgHeight,
        timestamp: row.timestamp,
        avgSize: row.avgSize,
      }));
      const weights = rows.map((row: any) => ({
        avgHeight: row.avgHeight,
        timestamp: row.timestamp,
        avgWeight: row.avgWeight,
      }));
      return { sizes, weights };
    } catch (e) {
      logger.err('Cannot generate block size and weight history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the historical averaged block sizes
   * @asyncSafe
   */
   public async $getHistoricalBlockSizes(div: number, interval: string | null): Promise<any> {
    try {
      let query = `SELECT
        CAST(AVG(height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        CAST(AVG(size) as INT) as avgSize
      FROM blocks
      WHERE stale = 0`;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      return rows;
    } catch (e) {
      logger.err('Cannot generate block size and weight history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get the historical averaged block weights
   * @asyncSafe
   */
   public async $getHistoricalBlockWeights(div: number, interval: string | null): Promise<any> {
    try {
      let query = `SELECT
        CAST(AVG(height) as INT) as avgHeight,
        CAST(AVG(UNIX_TIMESTAMP(blockTimestamp)) as INT) as timestamp,
        CAST(AVG(weight) as INT) as avgWeight
      FROM blocks
      WHERE stale = 0`;

      if (interval !== null) {
        query += ` AND blockTimestamp BETWEEN DATE_SUB(NOW(), INTERVAL ${interval}) AND NOW()`;
      }

      query += ` GROUP BY UNIX_TIMESTAMP(blockTimestamp) DIV ${div}`;

      const [rows]: any = await DB.query(query);
      return rows;
    } catch (e) {
      logger.err('Cannot generate block size and weight history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get a list of blocks that have been indexed
   * (includes stale blocks)
   * @asyncSafe
   */
  public async $getIndexedBlocks(): Promise<{ height: number, hash: string, stale: boolean }[]> {
    try {
      const [rows] = await DB.query(`SELECT height, hash, stale FROM blocks ORDER BY height DESC`) as RowDataPacket[][];
      return rows as { height: number, hash: string, stale: boolean }[];
    } catch (e) {
      logger.err('Cannot generate block size and weight history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get a list of blocks that have not had CPFP data indexed
   * @asyncSafe
   */
   public async $getCPFPUnindexedBlocks(): Promise<number[]> {
    try {
      const blockchainInfo = await bitcoinClient.getBlockchainInfo();
      const currentBlockHeight = blockchainInfo.blocks;
      let indexingBlockAmount = Math.min(config.MEMPOOL.INDEXING_BLOCKS_AMOUNT, currentBlockHeight);
      if (indexingBlockAmount <= -1) {
        indexingBlockAmount = currentBlockHeight + 1;
      }
      const minHeight = Math.max(0, currentBlockHeight - indexingBlockAmount + 1);

      const [rows] = await DB.query(`
        SELECT height
        FROM compact_cpfp_clusters
        WHERE height <= ? AND height >= ?
        GROUP BY height
        ORDER BY height DESC;
      `, [currentBlockHeight, minHeight]) as RowDataPacket[][];

      const indexedHeights = {};
      rows.forEach((row) => { indexedHeights[row.height] = true; });
      const allHeights: number[] = Array.from(Array(currentBlockHeight - minHeight + 1).keys(), n => n + minHeight).reverse();
      const unindexedHeights = allHeights.filter(x => !indexedHeights[x]);

      return unindexedHeights;
    } catch (e) {
      logger.err('Cannot fetch CPFP unindexed blocks. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Return the oldest block  from a consecutive chain of block from the most recent one
   * @asyncSafe
   */
  public async $getOldestConsecutiveBlock(): Promise<any> {
    try {
      const [rows]: any = await DB.query(`SELECT height, UNIX_TIMESTAMP(blockTimestamp) as timestamp, difficulty, bits FROM blocks WHERE stale = 0 ORDER BY height DESC`);
      for (let i = 0; i < rows.length - 1; ++i) {
        if (rows[i].height - rows[i + 1].height > 1) {
          return rows[i];
        }
      }
      return rows[rows.length - 1];
    } catch (e) {
      logger.err('Cannot generate block size and weight history. Reason: ' + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Get all blocks which have not be linked to a price yet
   * @asyncSafe
   */
  public async $getBlocksWithoutPrice(): Promise<object[]> {
    try {
      const [rows]: any[] = await DB.query(`
        SELECT UNIX_TIMESTAMP(blocks.blockTimestamp) as timestamp, blocks.height
        FROM blocks
        LEFT JOIN blocks_prices ON blocks.height = blocks_prices.height
        LEFT JOIN prices ON blocks_prices.price_id = prices.id
        WHERE blocks_prices.height IS NULL
          OR prices.id IS NULL
        ORDER BY blocks.height
      `);
      return rows;
    } catch (e) {
      logger.err('Cannot get blocks height and timestamp from the db. Reason: ' + (e instanceof Error ? e.message : e));
      return [];
    }
  }

  /**
   * Save block price by batch
   * @asyncSafe
   */
   public async $saveBlockPrices(blockPrices: BlockPrice[]): Promise<void> {
    try {
      let query = `INSERT INTO blocks_prices(height, price_id) VALUES`;
      for (const price of blockPrices) {
        query += ` (${price.height}, ${price.priceId}),`;
      }
      query = query.slice(0, -1);
      query += ` ON DUPLICATE KEY UPDATE price_id = VALUES(price_id)`;
      await DB.query(query);
    } catch (e: any) {
      if (e.errno === 1062) { // ER_DUP_ENTRY - This scenario is possible upon node backend restart
        logger.debug(`Cannot save blocks prices for blocks [${blockPrices[0].height} to ${blockPrices[blockPrices.length - 1].height}] because it has already been indexed, ignoring`);
      } else {
        logger.err(`Cannot save blocks prices for blocks [${blockPrices[0].height} to ${blockPrices[blockPrices.length - 1].height}] into db. Reason: ` + (e instanceof Error ? e.message : e));
      }
    }
  }

  /**
   * Get all indexed blocsk with missing coinstatsindex data
   * @asyncSafe
   */
  public async $getBlocksMissingCoinStatsIndex(maxHeight: number, minHeight: number): Promise<any> {
    try {
      const [blocks] = await DB.query(`
        SELECT height, hash
        FROM blocks
        WHERE height >= ${minHeight} AND height <= ${maxHeight} AND
          (utxoset_size IS NULL OR total_input_amt IS NULL) AND stale = 0
      `);
      return blocks;
    } catch (e) {
      logger.err(`Cannot get blocks with missing coinstatsindex. Reason: ` + (e instanceof Error ? e.message : e));
      return [];
    }
  }

  /**
   * Get all indexed blocks with missing coinbase addresses
   * (includes stale blocks)
   * @asyncSafe
   */
  public async $getBlocksWithoutCoinbaseAddresses(): Promise<any> {
    try {
      const [blocks] = await DB.query(`
        SELECT height, hash, coinbase_addresses
        FROM blocks
        WHERE coinbase_addresses IS NULL AND
          coinbase_address IS NOT NULL
        ORDER BY height DESC
      `);
      return blocks;
    } catch (e) {
      logger.err(`Cannot get blocks with missing coinbase addresses. Reason: ` + (e instanceof Error ? e.message : e));
      return [];
    }
  }

  /**
   * Save indexed median fee to avoid recomputing it later
   *
   * @param id
   * @param feePercentiles
   * @asyncSafe
   */
  public async $saveFeePercentilesForBlockId(id: string, feePercentiles: number[]): Promise<void> {
    try {
      await DB.query(`
        UPDATE blocks SET fee_percentiles = ?, median_fee_amt = ?
        WHERE hash = ?`,
        [JSON.stringify(feePercentiles), feePercentiles[3], id]
      );
    } catch (e) {
      logger.err(`Cannot update block fee_percentiles. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Save indexed effective fee statistics
   *
   * @param id
   * @param feeStats
   * @asyncSafe
   */
  public async $saveEffectiveFeeStats(id: string, feeStats: EffectiveFeeStats): Promise<void> {
    try {
      await DB.query(`
        UPDATE blocks SET median_fee = ?, fee_span = ?
        WHERE hash = ?`,
        [feeStats.medianFee, JSON.stringify(feeStats.feeRange), id]
      );
    } catch (e) {
      logger.err(`Cannot update block fee stats. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Save coinbase addresses
   *
   * @param id
   * @param addresses
   * @asyncSafe
   */
  public async $saveCoinbaseAddresses(id: string, addresses: string[]): Promise<void> {
    try {
      await DB.query(`
        UPDATE blocks SET coinbase_addresses = ?
        WHERE hash = ?`,
        [JSON.stringify(addresses), id]
      );
    } catch (e) {
      logger.err(`Cannot update block coinbase addresses. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Save pool
   *
   * @param id
   * @param poolId
   * @asyncSafe
   */
  public async $savePool(id: string, poolId: number): Promise<void> {
    try {
      await DB.query(`
        UPDATE blocks SET pool_id = ?, definition_hash = ?
        WHERE hash = ?`,
        [poolId, poolsUpdater.currentSha, id]
      );
    } catch (e) {
      logger.err(`Cannot update block pool. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Save block first seen times
   *
   * @param results
   * @asyncSafe
   */
  public async $saveFirstSeenTimes(results: { hash: string; firstSeen: number | null }[]): Promise<void> {
    if (!results.length) {
      return;
    }
    const CHUNK_SIZE = 1000;
    for (let i = 0; i < results.length; i += CHUNK_SIZE) {
      const chunk = results.slice(i, i + CHUNK_SIZE);
      const params: Array<string | number> = [];
      const selects = chunk.map(() => 'SELECT ? AS hash, FROM_UNIXTIME(?) AS first_seen').join(' UNION ALL ');
      for (const { hash, firstSeen } of chunk) {
        params.push(hash, firstSeen === null ? 1 : firstSeen); // Sentinel value 1 indicates that we could not find first seen time
      }
      const query = `
        UPDATE blocks AS b
        JOIN (
          ${selects}
        ) AS updates ON updates.hash = b.hash
        SET b.first_seen = updates.first_seen
      `;
      try {
        await DB.query(query, params);
      } catch (e) {
        logger.err(`Cannot batch update block first seen times. Reason: ` + (e instanceof Error ? e.message : e));
        throw e;
      }
    }
  }

  /**
   * Get all blocks which do not have a first seen time yet
   *
   * @param includeAlreadyTried Include blocks we have already tried to fetch first seen time for, identified by sentinel value 1
   */
  public async $getBlocksWithoutFirstSeen(includeAlreadyTried = false): Promise<{ hash: string; timestamp: number }[]> {
    try {
      const [rows]: any[] = await DB.query(`
        SELECT hash, UNIX_TIMESTAMP(blockTimestamp) as timestamp
        FROM blocks
        WHERE first_seen IS NULL
        ${includeAlreadyTried ? ' OR first_seen = FROM_UNIXTIME(1)' : ''}
      `);
      return rows;
    } catch (e: any) {
      logger.err(`Cannot fetch block first seen from db. Reason: ` + (e instanceof Error ? e.message : e));
      throw e;
    }
  }

  /**
   * Change which block at a height belongs to the canonical chain
   *
   * @param hash
   * @param height
   */
  /** @asyncUnsafe */
  public async $setCanonicalBlockAtHeight(hash: string | null, height: number): Promise<void> {
    const queries: Array<{query: string; params: Array<string | number>}> = [];
    if (hash) queries.push({query: 'UPDATE blocks SET stale = 0 WHERE hash = ?', params: [hash]});
    queries.push({query: 'UPDATE blocks SET stale = 1 WHERE height = ? AND hash != ?', params: [height, hash ?? '']});
    await DB.$atomicQuery(queries);
    this.invalidateBlockCountCache();
  }
  /**
   * Convert a mysql row block into a BlockExtended. Note that you
   * must provide the correct field into dbBlk object param
   *
   * @param dbBlk
   * @asyncUnsafe
   */
  private async formatDbBlockIntoExtendedBlock(dbBlk: DatabaseBlock): Promise<BlockExtended> {
    const blk: Partial<BlockExtended> = {};
    const extras: Partial<BlockExtension> = {};

    // IEsploraApi.Block
    blk.id = dbBlk.id;
    blk.height = dbBlk.height;
    blk.version = dbBlk.version;
    blk.timestamp = dbBlk.timestamp;
    blk.bits = dbBlk.bits;
    blk.nonce = dbBlk.nonce;
    blk.difficulty = dbBlk.difficulty;
    blk.merkle_root = dbBlk.merkle_root;
    blk.tx_count = dbBlk.tx_count;
    blk.size = dbBlk.size;
    blk.weight = dbBlk.weight;
    blk.previousblockhash = dbBlk.previousblockhash;
    blk.mediantime = dbBlk.mediantime;
    blk.indexVersion = dbBlk.index_version;
    // BlockExtension
    extras.totalFees = dbBlk.totalFees;
    extras.medianFee = dbBlk.medianFee;
    extras.feeRange = JSON.parse(dbBlk.feeRange);
    extras.reward = dbBlk.reward;
    extras.pool = {
      id: dbBlk.poolId,
      name: dbBlk.poolName,
      slug: dbBlk.poolSlug,
      minerNames: null,
    };
    extras.avgFee = dbBlk.avgFee;
    extras.avgFeeRate = dbBlk.avgFeeRate;
    extras.coinbaseRaw = dbBlk.coinbaseRaw;
    extras.coinbaseAddress = dbBlk.coinbaseAddress;
    extras.coinbaseAddresses = dbBlk.coinbaseAddresses ? JSON.parse(dbBlk.coinbaseAddresses) : [];
    extras.coinbaseSignature = dbBlk.coinbaseSignature;
    extras.coinbaseSignatureAscii = dbBlk.coinbaseSignatureAscii;
    extras.avgTxSize = dbBlk.avgTxSize;
    extras.totalInputs = dbBlk.totalInputs;
    extras.totalOutputs = dbBlk.totalOutputs;
    extras.totalOutputAmt = dbBlk.totalOutputAmt;
    extras.medianFeeAmt = dbBlk.medianFeeAmt;
    extras.feePercentiles = JSON.parse(dbBlk.feePercentiles);
    extras.segwitTotalTxs = dbBlk.segwitTotalTxs;
    extras.segwitTotalSize = dbBlk.segwitTotalSize;
    extras.segwitTotalWeight = dbBlk.segwitTotalWeight;
    extras.header = dbBlk.header,
    extras.utxoSetChange = dbBlk.utxoSetChange;
    extras.utxoSetSize = dbBlk.utxoSetSize;
    extras.totalInputAmt = dbBlk.totalInputAmt;
    extras.virtualSize = dbBlk.weight / 4.0;

    extras.firstSeen = null;
    if (config.CORE_RPC.DEBUG_LOG_PATH) {
      const dbFirstSeen = parseFloat(dbBlk.firstSeen);
      if (dbFirstSeen > 1) { // Sentinel value 1 indicates that we could not find first seen time
        extras.firstSeen = dbFirstSeen;
      }
    }

    // Re-org can happen after indexing so we need to always get the
    // latest state from core
    extras.orphans = chainTips.getOrphanedBlocksAtHeight(dbBlk.height);

    // Match rate is not part of the blocks table, but it is part of APIs so we must include it
    extras.matchRate = null;
    extras.expectedFees = null;
    extras.expectedWeight = null;
    if (config.MEMPOOL.AUDIT) {
      const auditScore = await BlocksAuditsRepository.$getBlockAuditScore(dbBlk.id);
      if (auditScore != null) {
        extras.matchRate = auditScore.matchRate;
        extras.expectedFees = auditScore.expectedFees;
        extras.expectedWeight = auditScore.expectedWeight;
      }
    }

    // If we're missing block summary related field, check if we can populate them on the fly now
    // This is for example triggered upon re-org
    if (Common.blocksSummariesIndexingEnabled() &&
      (extras.medianFeeAmt === null || extras.feePercentiles === null))
    {
      extras.feePercentiles = await BlocksSummariesRepository.$getFeePercentilesByBlockId(dbBlk.id);
      if (extras.feePercentiles === null) {
        let summary;
        let summaryVersion = 0;
        if (config.MEMPOOL.BACKEND === 'esplora') {
          const txs = (await bitcoinApi.$getTxsForBlock(dbBlk.id, dbBlk.stale)).map(tx => transactionUtils.extendTransaction(tx));
          summary = blocks.summarizeBlockTransactions(dbBlk.id, dbBlk.height, txs);
          summaryVersion = 1;
        } else {
          // Call Core RPC
          const block = await bitcoinClient.getBlock(dbBlk.id, 2);
          summary = blocks.summarizeBlock(block);
        }

        await BlocksSummariesRepository.$saveTransactions(dbBlk.height, dbBlk.id, summary.transactions, summaryVersion);
        extras.feePercentiles = await BlocksSummariesRepository.$getFeePercentilesByBlockId(dbBlk.id);
      }
      if (extras.feePercentiles !== null) {
        extras.medianFeeAmt = extras.feePercentiles[3];
        await this.$updateFeeAmounts(dbBlk.id, extras.feePercentiles, extras.medianFeeAmt);
      }
    }

    if (extras.pool.name === 'OCEAN') {
      extras.pool.minerNames = parseDATUMTemplateCreator(extras.coinbaseRaw);
    }

    blk.extras = <BlockExtension>extras;
    return <BlockExtended>blk;
  }

  // Execute reindexing tasks & lazy schema migrations
  public async $migrateBlocks(): Promise<number> {
    let blocksMigrated = 0;
    blocksMigrated = await this.$migrateBlocksToV1();
    if (blocksMigrated > 0) {
      // return early, run the next migration on the next indexing loop
      return blocksMigrated;
    }
    return 0;
  }

  // migration to fix median fee bug
  /** @asyncSafe */
  private async $migrateBlocksToV1(): Promise<number> {
    let blocksMigrated = 0;
    try {
      // median fee bug only affects mmre-than-half but less-than-completely full blocks
      const minWeight = config.MEMPOOL.BLOCK_WEIGHT_UNITS / 2 - (config.MEMPOOL.BLOCK_WEIGHT_UNITS / 800);
      const maxWeight = config.MEMPOOL.BLOCK_WEIGHT_UNITS - (config.MEMPOOL.BLOCK_WEIGHT_UNITS / 400);
      const [rows]: any[] = await DB.query(`
        SELECT height, hash, index_version
        FROM blocks
        WHERE index_version < 1
          AND weight >= ?
          AND weight <= ?
        ORDER BY height DESC
      `, [minWeight, maxWeight]);
      const blocksToMigrate = rows.length;

      let timer = Date.now() / 1000;
      const startedAt = Date.now() / 1000;

      for (const row of rows) {
        // fetch block summary
        const transactions = await blocks.$getStrippedBlockTransactions(row.hash);
        // recalculate effective fee statistics using latest methodology
        const feeStats = Common.calcEffectiveFeeStatistics(transactions.map(tx => ({
          weight: tx.vsize * 4,
          effectiveFeePerVsize: tx.rate,
          txid: tx.txid,
          acceleration: tx.acc,
        })));

        // update block db
        await DB.query(`
          UPDATE blocks SET index_version = 1, median_fee = ?, fee_span = ?
          WHERE hash = ?`,
          [feeStats.medianFee, JSON.stringify(feeStats.feeRange), row.hash]
        );

        const elapsedSeconds = (Date.now() / 1000) - timer;
        if (elapsedSeconds > 5) {
          const runningFor = (Date.now() / 1000) - startedAt;
          const blockPerSeconds = blocksMigrated / elapsedSeconds;
          const progress = Math.round(blocksMigrated / blocksToMigrate * 10000) / 100;
          logger.debug(`Migrating blocks to version 1 | ~${blockPerSeconds.toFixed(2)} blocks/sec | height: ${row.height} | total: ${blocksMigrated}/${blocksToMigrate} (${progress}%) | elapsed: ${runningFor.toFixed(2)} seconds`);
          timer = Date.now() / 1000;
        }

        blocksMigrated++;
      }
      logger.notice(`Migrating blocks to version 1 completed: migrated ${blocksMigrated} blocks`);
    } catch (e) {
      logger.err(`Migrating blocks to version 1 failed. Trying again later. Reason: ${(e instanceof Error ? e.message : e)}`);
      throw e;
    }
    return blocksMigrated;
  }
}

export default new BlocksRepository();
