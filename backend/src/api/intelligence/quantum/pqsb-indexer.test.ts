import * as fs from 'fs';
import * as path from 'path';
import { CoreBlockV3, PqsbCoreRpc, PqsbSegwitService, PqsbValidationError } from './pqsb-indexer';
import { InMemoryPqsbStorage } from './pqsb-store';

interface MainnetFixture {
  height: number;
  blockHash: string;
  blockTime: number;
  txid: string;
  hex: string;
  vsize: number;
  feeSats: number;
  vin: number;
  fundingTxid: string;
  fundingVout: number;
  fundingHeight: number;
  prevoutValueSats: number;
  prevoutScriptPubKeyHex: string;
  witness: string[];
}

const fixtures: Record<string, MainnetFixture> = JSON.parse(
  fs.readFileSync(path.join(__dirname, '__fixtures__', 'pqsb-mainnet-fixtures.json'), 'utf8')
);

function fixtureToBlockTx(f: MainnetFixture) {
  return {
    txid: f.txid,
    hex: f.hex,
    vsize: f.vsize,
    fee: f.feeSats / 1e8,
    vin: [
      {
        txid: f.fundingTxid,
        vout: f.fundingVout,
        txinwitness: f.witness,
        prevout: {
          height: f.fundingHeight,
          value: f.prevoutValueSats / 1e8,
          scriptPubKey: { hex: f.prevoutScriptPubKeyHex },
        },
      },
    ],
    vout: [{ value: (f.prevoutValueSats - f.feeSats) / 1e8 }],
  };
}

describe('PqsbSegwitService (indexer backfill, restart/resume, reorg rollback, feed, tx lookup)', () => {
  it('backfills blocks, separates recognized spends from unknown/legacy, links funding outpoints, and paginates with stable cursors', async () => {
    const storage = new InMemoryPqsbStorage();
    const blocksByHeight = new Map<number, CoreBlockV3>([
      [
        978243,
        {
          height: 978243,
          hash: '00'.repeat(31) + '01',
          previousblockhash: '00'.repeat(32),
          time: 1796100000,
          tx: [],
        },
      ],
      [
        978244,
        {
          height: 978244,
          hash: '00'.repeat(31) + '02',
          previousblockhash: '00'.repeat(31) + '01',
          time: 1796100600,
          tx: [fixtureToBlockTx(fixtures.first_clamped), fixtureToBlockTx(fixtures.legacy_negative)],
        },
      ],
      [
        978245,
        {
          height: 978245,
          hash: '00'.repeat(31) + '03',
          previousblockhash: '00'.repeat(31) + '02',
          time: 1796101200,
          tx: [fixtureToBlockTx(fixtures.nopins_90_level80), fixtureToBlockTx(fixtures.unknown_segwit)],
        },
      ],
      [
        978246,
        {
          height: 978246,
          hash: '00'.repeat(31) + '04',
          previousblockhash: '00'.repeat(31) + '03',
          time: 1796101800,
          tx: [fixtureToBlockTx(fixtures.pins_79_level88)],
        },
      ],
    ]);

    const rpc: PqsbCoreRpc = {
      getBlockchainInfo: async () => ({ blocks: 978246, bestblockhash: '00'.repeat(31) + '04', pruned: false }),
      getBlockHash: async (h) => blocksByHeight.get(h)!.hash,
      getBlockV3: async (hash) => [...blocksByHeight.values()].find((b) => b.hash === hash)!,
    };

    const service = new PqsbSegwitService(storage, rpc, {
      network: 'mainnet',
      startHeight: 978243,
      enabled: true,
      backfillYieldMs: 0,
    });

    await service.syncOnce();
    // Idempotent duplicate pass should not duplicate rows
    await service.syncOnce();

    const page1 = await service.getFeed({ limitRaw: '2' });
    expect(page1.coverage.status).toBe('complete');
    expect(page1.coverage.indexedTipHeight).toBe(978246);
    expect(page1.summary.recognizedSpendInputs).toBe(3);
    expect(page1.summary.unknownSegwitCandidatesExcluded).toBe(1);
    expect(page1.items).toHaveLength(2);
    expect(page1.items[0].txid).toBe(fixtures.pins_79_level88.txid);
    expect(page1.items[1].txid).toBe(fixtures.nopins_90_level80.txid);
    expect(page1.nextCursor).toBeTruthy();

    const page2 = await service.getFeed({ limitRaw: '2', cursorRaw: page1.nextCursor! });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].txid).toBe(fixtures.first_clamped.txid);
    expect(page2.nextCursor).toBeNull();

    // Funding tx lookup resolves reciprocal link to exact spend input
    const fundingLookup = await service.getTransactionLookup(fixtures.pins_79_level88.fundingTxid);
    expect(fundingLookup.hasFundingLink).toBe(true);
    expect(fundingLookup.hasRecognizedSpend).toBe(false);
    expect(fundingLookup.fundingLinks).toHaveLength(1);
    expect(fundingLookup.fundingLinks[0]).toMatchObject({
      vout: fixtures.pins_79_level88.fundingVout,
      spendTxid: fixtures.pins_79_level88.txid,
      spendVin: 0,
      layout: 'p2wsh-pins',
    });

    // Unknown layout tx is excluded from recognized spends
    const unknownLookup = await service.getTransactionLookup(fixtures.unknown_segwit.txid);
    expect(unknownLookup.hasRecognizedSpend).toBe(false);
    expect(unknownLookup.spends).toHaveLength(0);
    expect(unknownLookup.unknownCandidatesExcluded).toBe(1);

    // Legacy negative tx has zero recognized spends or funding links
    const legacyLookup = await service.getTransactionLookup(fixtures.legacy_negative.txid);
    expect(legacyLookup.hasRecognizedSpend).toBe(false);
    expect(legacyLookup.unknownCandidatesExcluded).toBe(0);
  });

  it('rolls back spends and retrospective funding links on reorg, then replays the new chain cleanly', async () => {
    const storage = new InMemoryPqsbStorage();
    let reorged = false;

    const chainA = new Map<number, CoreBlockV3>([
      [
        978243,
        { height: 978243, hash: 'aa'.repeat(32), previousblockhash: '00'.repeat(32), time: 1796100000, tx: [] },
      ],
      [
        978244,
        {
          height: 978244,
          hash: 'ab'.repeat(32),
          previousblockhash: 'aa'.repeat(32),
          time: 1796100600,
          tx: [fixtureToBlockTx(fixtures.pins_79_level88)],
        },
      ],
    ]);

    const chainB = new Map<number, CoreBlockV3>([
      [
        978243,
        { height: 978243, hash: 'aa'.repeat(32), previousblockhash: '00'.repeat(32), time: 1796100000, tx: [] },
      ],
      [
        978244,
        {
          height: 978244,
          hash: 'bb'.repeat(32),
          previousblockhash: 'aa'.repeat(32),
          time: 1796100700,
          tx: [fixtureToBlockTx(fixtures.first_clamped)],
        },
      ],
    ]);

    const active = () => (reorged ? chainB : chainA);
    const rpc: PqsbCoreRpc = {
      getBlockchainInfo: async () => ({ blocks: 978244, bestblockhash: active().get(978244)!.hash, pruned: false }),
      getBlockHash: async (h) => active().get(h)!.hash,
      getBlockV3: async (hash) => [...active().values()].find((b) => b.hash === hash)!,
    };

    const service = new PqsbSegwitService(storage, rpc, {
      network: 'mainnet',
      startHeight: 978243,
      enabled: true,
      backfillYieldMs: 0,
    });

    await service.syncOnce();
    expect((await service.getTransactionLookup(fixtures.pins_79_level88.fundingTxid)).hasFundingLink).toBe(true);

    // Simulate reorg + restart with a fresh service instance sharing persistent storage
    reorged = true;
    const restarted = new PqsbSegwitService(storage, rpc, {
      network: 'mainnet',
      startHeight: 978243,
      enabled: true,
      backfillYieldMs: 0,
    });
    await restarted.syncOnce();

    const feed = await restarted.getFeed({});
    expect(feed.coverage.reorgCount).toBe(1);
    expect(feed.coverage.indexedTipHash).toBe('bb'.repeat(32));
    expect(feed.items.map((i) => i.txid)).toEqual([fixtures.first_clamped.txid]);
    // Orphaned spend's retrospective funding link was rolled back
    expect((await restarted.getTransactionLookup(fixtures.pins_79_level88.fundingTxid)).hasFundingLink).toBe(false);
    expect((await restarted.getTransactionLookup(fixtures.first_clamped.fundingTxid)).hasFundingLink).toBe(true);
  });

  it('validates input query parameters strictly and surfaces pruned gaps honestly', async () => {
    const storage = new InMemoryPqsbStorage();
    const rpc: PqsbCoreRpc = {
      getBlockchainInfo: async () => ({
        blocks: 979000,
        bestblockhash: 'cc'.repeat(32),
        pruned: true,
        pruneheight: 978500,
      }),
      getBlockHash: async () => 'cc'.repeat(32),
      getBlockV3: async () => {
        throw new Error('should not fetch pruned block');
      },
    };
    const service = new PqsbSegwitService(storage, rpc, {
      network: 'mainnet',
      startHeight: 978243,
      enabled: true,
      backfillYieldMs: 0,
    });

    await service.syncOnce();
    const feed = await service.getFeed({});
    expect(feed.coverage.status).toBe('incomplete');
    expect(feed.coverage.gapNote).toContain('pruned');

    await expect(service.getFeed({ limitRaw: '500' })).rejects.toThrow(PqsbValidationError);
    await expect(service.getFeed({ cursorRaw: 'not-valid-base64-json' })).rejects.toThrow(PqsbValidationError);
    await expect(service.getFeed({ layoutRaw: 'legacy-four-206' })).rejects.toThrow(PqsbValidationError);
    await expect(service.getTransactionLookup('not-a-txid')).rejects.toThrow(PqsbValidationError);
  });
});
