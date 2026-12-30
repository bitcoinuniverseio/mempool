// Deterministic fixtures for the Dogecoin and Zcash explorer pages.
//
// These pages shipped with no visual coverage at all: the matrix knew about
// thirteen Bitcoin routes and nothing else, so eleven chain routes reached
// production without a single screenshot, contrast probe or unfinished-page
// check ever looking at them.
//
// They live in their own file rather than in fixtures.mjs because they answer
// a different API surface (the chain-domain routes the overlay owns) and
// because the states worth pinning here are different: a chain behind its own
// tip, an authority that is degraded rather than down, and a Zcash transaction
// whose shielded side cannot be read at all. Those three are the states the
// interface has to be honest about, and none of them exist on the Bitcoin
// routes.

import { deflateSync } from 'node:zlib';
import { blockAssetActivity, blockEvent, blockProtocol } from './fixtures.mjs';

const DOGE_TXID = '4c8f0b2e6a1d5937c0f4b8e2a6d0c4f8b2e6a0d4c8f2b6e0a4d8c2f6b0e4a8d2';
const DOGE_BLOCK = 'e1b5f9d3a7c2064e8b1d5f9a3c7e0246b8d2f6a0c4e8b2d6f0a4c8e2b6d0f4a8';
const DOGE_ADDRESS = 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L';
const ZEC_TXID = '7a3e1c5f9b2d6048a2c6e0f4b8d2a6c0e4f8b2d6a0c4e8f2b6d0a4c8e2f6b0d4';
const ZEC_ADDRESS = 't1SEgZvXCu3ceE42qrq5pCeSq7HbLjX8NJv';
const ZEC_BLOCK = '00000000004db04aba335b14021f8dd4fa02a0a954edad7da547c3a4fd917141';
const ZEC_ZRC20 = 'ZERO';
const DOGE_DUNE_ID = '5084000:1';
// The Zerdinals reveal inside ZEC_BLOCK, as the block payload below lists it.
const ZEC_INSCRIPTION_TXID = '219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7';

/**
 * A chain capability envelope. Dogecoin is at its tip and complete; Zcash is
 * behind and partial, which is the honest state a reader has to be able to
 * tell apart from a chain that is simply down.
 */
function capability(chain, overrides = {}) {
  const asset = chain === 'dogecoin'
    ? { symbol: 'DOGE', name: 'Dogecoin', precision: 8, atomicUnit: 'koinu' }
    : { symbol: 'ZEC', name: 'Zcash', precision: 8, atomicUnit: 'zatoshi' };
  const observedAt = new Date(Date.now() - 20_000).toISOString();
  return {
    schemaVersion: 'universe-chain-capability-v1',
    chain,
    network: 'mainnet',
    asset,
    ready: true,
    tip: {
      // The real Zcash tip on 2026-08-29, twelve blocks above the height the
      // status fixture reports as behind. It used to sit below the height of
      // the Zcash block the same run renders, which is a page contradicting
      // itself, and it read that way for as long as the two numbers were
      // chosen separately.
      heightAtomic: chain === 'dogecoin' ? '5623041' : '3464729',
      blockHash: chain === 'dogecoin' ? DOGE_BLOCK : 'f'.repeat(64),
      observedAt,
    },
    sync: { state: 'ready', initialBlockDownload: false, progressDecimal: '1', updatedAt: observedAt },
    mempool: {
      supported: true,
      state: 'ready',
      completeness: 'complete',
      snapshotId: 'snap-4812',
      sequenceAtomic: '148201',
      observedAt,
    },
    // What each chain declared on 2026-08-29, read from the live capability
    // document rather than assumed. Zcash was marked here as unable to answer
    // a block lookup while production answered one, so the overview said the
    // page was not offered and nothing ever rendered the page that was.
    reads: {
      transaction: true,
      block: true,
      address: true,
      outpoint: true,
      feeEstimates: true,
      projectedBlocks: false,
    },
    protocols: chain === 'dogecoin'
      ? [
          { protocolId: 'doginals', state: 'ready', coverage: 'complete', updatedAt: observedAt, lagBlocksAtomic: '0', degradedReasons: [] },
          { protocolId: 'drc20', state: 'ready', coverage: 'complete', updatedAt: observedAt, lagBlocksAtomic: '0', degradedReasons: [] },
          // `tap_doge`, not `doge-tap`: the capability envelope and the route
          // are different namespaces, and a fixture written in the route's
          // spelling cannot see a reader that only knows one of them.
          { protocolId: 'tap_doge', state: 'degraded', coverage: 'partial', updatedAt: observedAt, lagBlocksAtomic: '184', degradedReasons: ['protocol-authority-stale'] },
        ]
      : [
          { protocolId: 'zerdinals', state: 'ready', coverage: 'partial', updatedAt: observedAt, lagBlocksAtomic: '12', degradedReasons: [] },
          { protocolId: 'zrunes', state: 'ready', coverage: 'partial', updatedAt: observedAt, lagBlocksAtomic: '12', degradedReasons: [] },
          { protocolId: 'zrc20', state: 'degraded', coverage: 'partial', updatedAt: observedAt, lagBlocksAtomic: '12', degradedReasons: ['protocol-history-partial'] },
        ],
    coverage: {
      confirmedHistory: chain === 'dogecoin' ? 'complete' : 'partial',
      addressHistory: chain === 'dogecoin' ? 'complete' : 'partial',
      protocolHistory: 'partial',
    },
    updatedAt: observedAt,
    lagBlocksAtomic: chain === 'dogecoin' ? '0' : '12',
    degradedReasons: [],
    release: { sha: 'a1b2c3d' },
    ...overrides,
  };
}

/** A confirmed Dogecoin transaction: two inputs, a payment and a change output. */
function dogecoinTransaction() {
  return {
    schemaVersion: 'universe-transaction-v1',
    chain: 'dogecoin',
    network: 'mainnet',
    txid: DOGE_TXID,
    status: 'confirmed',
    firstSeenAt: '2026-08-29T03:58:12.000Z',
    observedAt: '2026-08-29T04:02:00.000Z',
    confirmedAt: '2026-08-29T04:02:00.000Z',
    removedAt: null,
    block: { hash: DOGE_BLOCK, heightAtomic: '5623038', time: '2026-08-29T04:02:00.000Z' },
    confirmationsAtomic: '3',
    sizeBytesAtomic: '486',
    fee: { amountAtomic: '113400000', rateDecimal: '2.33', rateUnit: 'DOGE/kB', model: 'per-kilobyte' },
    conflicts: [],
    replacement: null,
    expiry: null,
    transparent: {
      inputs: [
        {
          indexAtomic: '0', previousOutpoint: `${DOGE_TXID}:1`, address: DOGE_ADDRESS, valueAtomic: '480000000000', coinbase: false,
          // The authority keeps no inventory for a spent output, so an input
          // is out of coverage rather than a fabricated empty inventory.
          assets: { positions: [], coverage: 'out-of-coverage', coveredProtocolIds: [] },
        },
        {
          indexAtomic: '1', previousOutpoint: `${DOGE_TXID}:0`, address: 'DKuVPFPZUwMcNCU9hYzB4Mp3cRVJPuZLyq', valueAtomic: '120000000000', coinbase: false,
          assets: { positions: [], coverage: 'out-of-coverage', coveredProtocolIds: [] },
        },
      ],
      outputs: [
        {
          indexAtomic: '0', address: 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', valueAtomic: '525000000000', spent: false,
          // One unspent output carrying two protocols at once: a Doginal
          // inscription and a dune balance with its own divisibility.
          assets: {
            positions: [
              {
                outpoint: `${DOGE_TXID}:0`, vout: 0, valueSatsAtomic: '525000000000',
                asset: { protocolId: 'doginals', assetId: `${DOGE_TXID}i0`, assetKind: 'inscription' },
                ownerAddress: 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', state: 'active',
                evidence: { authorityId: 'ord-dogecoin', protocolId: 'doginals', releaseSha: 'ord-dogecoin-0.19', schemaVersion: 'ord-dogecoin-json-api', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' }, checkedAt: '2026-08-29T04:05:00.000Z' },
              },
              {
                outpoint: `${DOGE_TXID}:0`, vout: 0, valueSatsAtomic: '525000000000',
                asset: { protocolId: 'dunes', assetId: 'VERY•MUCH•DUNE', displayName: 'VERY•MUCH•DUNE', ticker: '▪', assetKind: 'fungible', decimals: 8 },
                quantityAtomic: '250000000000',
                ownerAddress: 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', state: 'active',
                evidence: { authorityId: 'ord-dogecoin', protocolId: 'dunes', releaseSha: 'ord-dogecoin-0.19', schemaVersion: 'ord-dogecoin-json-api', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' }, checkedAt: '2026-08-29T04:05:00.000Z' },
              },
            ],
            coverage: 'complete',
            coveredProtocolIds: ['doginals', 'dunes'],
          },
        },
        {
          indexAtomic: '1', address: DOGE_ADDRESS, valueAtomic: '74886600000', spent: true,
          assets: { positions: [], coverage: 'out-of-coverage', coveredProtocolIds: [] },
        },
      ],
    },
    shielded: null,
    protocolActions: {
      candidates: [],
      confirmed: [
        {
          eventId: 'doginals:1', protocolId: 'doginals', state: 'confirmed-accepted', actionType: 'inscribe', evidenceIds: ['ord-dogecoin:5623038'],
          asset: { protocolId: 'doginals', assetId: `${DOGE_TXID}i0`, assetKind: 'inscription' },
          outputOutpoints: [`${DOGE_TXID}:0`],
        },
        { eventId: 'drc20:1', protocolId: 'drc20', state: 'confirmed-rejected', actionType: 'mintOverCap', evidenceIds: ['ord-dogecoin:5623038'] },
      ],
    },
    evidenceIds: ['dogecoin-blockbook:transaction'],
    completeness: 'complete',
    assetFlow: {
      checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' },
      complete: false,
      unknownAttachmentCount: 0,
      outOfCoverageCount: 3,
      coveredProtocolIds: ['doginals', 'dunes'],
    },
  };
}

/**
 * A Zcash transaction with both a transparent and a shielded side, still in
 * the pending set. It is the one fixture that proves the page reports shielded
 * structure without reporting shielded participants.
 */
function zcashTransaction() {
  return {
    schemaVersion: 'universe-transaction-v1',
    chain: 'zcash',
    network: 'mainnet',
    txid: ZEC_TXID,
    status: 'observed',
    firstSeenAt: '2026-08-29T05:01:44.000Z',
    observedAt: '2026-08-29T05:02:10.000Z',
    confirmedAt: null,
    removedAt: null,
    block: null,
    confirmationsAtomic: '0',
    sizeBytesAtomic: '2104',
    // Exactly what production sends for a pending shielded transaction. The
    // fee is public and is reported, cross-checked between the node's own
    // pending set and the transparent value pool arithmetic, alongside the
    // ZIP-317 rule the transaction is read under.
    fee: {
      amountAtomic: '20000',
      rateDecimal: null,
      rateUnit: 'zatoshi/logical-action',
      logicalActionsAtomic: '4',
      model: 'ZIP-317-revision-1',
      evidence: {
        source: 'node-and-value-pool',
        nodeAmountAtomic: '20000',
        valuePoolAmountAtomic: '20000',
        unavailableReason: null,
      },
      rule: {
        name: 'ZIP-317-revision-1',
        revision: '1',
        supported: true,
        branchId: '37a5165b',
        upgradeName: 'NU6.3',
        activationBasis: 'next-block',
        activationHeightAtomic: '3428143',
        marginalFeeAtomic: '5000',
        graceActionsAtomic: '2',
        logicalActionsAtomic: '4',
        conventionalFeeAtomic: '20000',
        unsupportedReason: null,
        evidenceSource: 'zebra:getblockchaininfo:upgrades',
      },
    },
    conflicts: [],
    replacement: null,
    expiry: { heightAtomic: '2884160', state: 'pending' },
    transparent: {
      inputs: [
        { indexAtomic: '0', previousOutpoint: `${ZEC_TXID}:0`, address: 't1WhKz4uNbLBmYMsJvUeAqDPxKfR2nGdTca', valueAtomic: '250000000', coinbase: false },
      ],
      outputs: [
        { indexAtomic: '0', address: 't1QjR7bYpNvA3kHsWmEzXuF9dLcT6gVbKrn', valueAtomic: '99980000', spent: null },
      ],
    },
    shielded: {
      sproutJoinSplitsAtomic: '0',
      saplingSpendsAtomic: '0',
      saplingOutputsAtomic: '0',
      orchardActionsAtomic: '4',
      ironwoodActionsAtomic: '0',
      valueBalanceAtomic: '-150000000',
      privacyNotice:
        'Orchard actions hide their sender, recipient and amount. This explorer reports how many there are and nothing else about them.',
    },
    protocolActions: {
      candidates: [
        { eventId: 'zerdinals:c1', protocolId: 'zerdinals', state: 'candidate', actionType: 'inscribe', evidenceIds: [] },
      ],
      confirmed: [],
    },
    evidenceIds: ['zcash-indexer:mempool'],
    completeness: 'partial',
  };
}

/** One pending Dogecoin transaction, in the envelope shape the live API sends. */
function pendingDogecoinTransaction(txid, feeAtomic, sizeBytes, firstSeenAt) {
  const confirmed = dogecoinTransaction();
  return {
    ...confirmed,
    txid,
    status: 'pending',
    firstSeenAt,
    confirmedAt: null,
    block: null,
    confirmationsAtomic: '0',
    sizeBytesAtomic: sizeBytes,
    fee: { amountAtomic: feeAtomic, rateDecimal: null, rateUnit: null },
    protocolActions: { candidates: [], confirmed: [] },
    completeness: 'partial',
  };
}

/**
 * A ZRC-20 token as the live authority reports one: the whole ledger twice,
 * once under each ruleset, and a divergence summary naming where the two
 * disagree. The shape follows /api/v1/zcash/protocols/zrc20/ZERO as captured
 * on 2026-08-30; the figures are fixture values.
 */
function zrc20Token(tick, overrides = {}) {
  const ledger = {
    max_supply: '21000000000000000000000000',
    mint_limit: '1000000000000000000000',
    minted: '21000000000000000000000000',
    burned: '0',
    shielded: '6000000000000000000000',
    circulating: '20994000000000000000000000',
    mint_count: '21120',
    holders: '2330',
    mint_progress: { minted: '21000000000000000000000000', max_supply: '21000000000000000000000000' },
    status: 'minted',
  };
  return {
    tick,
    tick_key: Buffer.from(tick.toLowerCase()).toString('hex'),
    decimals: '18',
    deploy_inscription_id: `${ZEC_TXID}i0`,
    deploy_txid: ZEC_TXID,
    deploy_height: '3133112',
    deployer_address: ZEC_ADDRESS,
    rulesets: {
      zord: { ...ledger },
      zecscriptions: { ...ledger },
    },
    divergence: { diverges: false, fields: [], absent_from: [], unevaluated: [] },
    ...overrides,
  };
}

/** The token whose readings disagree, which is what the pages exist to show. */
function zrc20DivergingToken() {
  const token = zrc20Token(ZEC_ZRC20);
  token.rulesets.zecscriptions = {
    ...token.rulesets.zecscriptions,
    mint_count: '21000',
    holders: '2539',
  };
  token.divergence = {
    diverges: true,
    fields: ['mint_count', 'holders'],
    absent_from: [],
    unevaluated: [
      {
        id: 'zecscriptions-protocol-v2-reveal-outputs',
        summary: 'zecscriptions protocol version 2 requires three reveal outputs: the minter at vout 0, a deployer share of 19200 zatoshis at vout 1, and a platform share of 172800 zatoshis at vout 2.',
        reason: 'No activation height for protocol version 2 is recorded in the compatibility matrix, so applying the rule would require inventing one. Neither ruleset evaluates it.',
      },
      {
        id: 'shielded-settlement-accounting',
        summary: 'A settlement spend into a fully shielded transaction is a permanent burn in zord accounting.',
        reason: 'Reported as its own bucket rather than as a ruleset switch. Shielded and burned totals are published separately so either accounting can be derived exactly.',
      },
    ],
  };
  return token;
}

function zrc20Envelope(body) {
  return {
    schemaVersion: 'zcash-metaprotocols-api-v1',
    chain: 'zcash',
    network: 'mainnet',
    checkpoint: { height: '3465589', hash: ZEC_BLOCK },
    coverage: {
      scannedHeight: 3465589,
      networkHeight: 3465590,
      blocksBehindNetwork: 1,
      nodeSynced: true,
      verificationProgress: 1,
      chainComplete: true,
    },
    lens: 'zord',
    rulesets: ['zord', 'zecscriptions'],
    ...body,
  };
}

/**
 * One dune as the authority contract reports it. The digits are chosen so a
 * wrong shift is visible: divisibility 8, supply one hundred million.
 */
function dogeDune(dune, duneId, overrides = {}) {
  return {
    dune,
    duneId,
    numberAtomic: '1',
    symbol: 'D',
    divisibilityAtomic: '8',
    etchingTxid: DOGE_TXID,
    supplyAtomic: '10000000000000000',
    premineAtomic: '100000000',
    mintsAtomic: '21000',
    burnedAtomic: '0',
    etchedHeightAtomic: '5084000',
    etchedTimestampAtomic: '1700000000',
    mintable: true,
    ...overrides,
  };
}

function dogeDuneEnvelope(body) {
  return {
    chain: 'dogecoin',
    network: 'mainnet',
    blockCountAtomic: '5900001',
    blockHash: DOGE_BLOCK,
    inventoryComplete: true,
    ...body,
  };
}

/**
 * One asset summary for a chain transaction page.
 *
 * Deliberately inconclusive: `totalCount` is null whenever any roster protocol
 * has no transaction reader, which is the state every deployment is actually in
 * and the state the panel has to render honestly.
 */
function chainAssetSummary(input) {
  const checkpoint = {
    chain: input.chain,
    network: 'mainnet',
    heightAtomic: input.heightAtomic,
    blockHash: input.blockHash,
    reorgEpoch: '0',
    observedAt: '2026-08-29T04:05:00.000Z',
  };
  const evidence = {
    authorityId: input.authorityId,
    protocolId: input.protocolId,
    coverage: 'complete',
    checkedAt: '2026-08-29T04:05:00.000Z',
    checkpoint,
  };
  return {
    schemaVersion: 'universe-transaction-asset-summary-v1',
    chain: input.chain,
    network: 'mainnet',
    txid: input.txid,
    status: 'confirmed',
    assets: [
      {
        chain: input.chain,
        network: 'mainnet',
        protocolId: input.protocolId,
        assetId: input.assetId,
        ruleset: null,
        assetKind: input.assetKind,
        displayName: input.displayName,
        ticker: input.ticker,
        decimals: input.decimals,
        logo: null,
        inputs: { quantityAtomic: '0', positionCountAtomic: '0', complete: true },
        outputs: {
          quantityAtomic: input.quantityAtomic,
          positionCountAtomic: '1',
          complete: true,
        },
        effects: [
          {
            eventId: `${input.txid}:${input.protocolId}:0`,
            actionType: 'transfer',
            quantityAtomic: input.quantityAtomic,
            accepted: true,
            evidence,
          },
        ],
        evidence: [evidence],
      },
    ],
    perProtocolCoverage: [
      {
        protocolId: input.protocolId,
        chain: input.chain,
        network: 'mainnet',
        state: 'complete',
        reason: 'reader-answered',
      },
      ...input.unreadProtocols.map((protocolId) => ({
        protocolId,
        chain: input.chain,
        network: 'mainnet',
        state: 'unconfigured',
        reason: 'no-transaction-reader',
      })),
    ],
    counts: {
      fungibleTypeCountAtomic: input.assetKind === 'fungible' ? '1' : '0',
      collectibleItemCountAtomic: input.assetKind === 'inscription' ? '1' : '0',
      otherAssetCountAtomic: '0',
      protocolCountAtomic: '1',
      knownCountAtomic: '1',
      totalCount: input.unreadProtocols.length === 0 ? 1 : null,
    },
    retryAfterSeconds: input.unreadProtocols.length === 0 ? null : 5,
    checkpoint,
  };
}

export const chainFixtures = {
  '/api/v1/chains': [capability('bitcoin'), capability('dogecoin'), capability('zcash')],

  '/api/v1/dogecoin/status': capability('dogecoin'),
  '/api/v1/zcash/status': capability('zcash'),

  // The asset summary each chain transaction page reads.
  //
  // These were missing, and the panel's request failed closed. It went unnoticed
  // because other missing fixtures on the same pages raised parse failures first
  // and the pages never rendered far enough to ask.
  //
  // Neither states a total: one protocol answered and the rest of the chain's
  // roster has no transaction reader, so a total would contradict its own
  // coverage and the decoder rejects that.
  [`/api/v1/universe/transactions/${DOGE_TXID}/assets`]: chainAssetSummary({
    chain: 'dogecoin',
    txid: DOGE_TXID,
    blockHash: DOGE_BLOCK,
    heightAtomic: '5623041',
    protocolId: 'doginals',
    assetId: `${DOGE_TXID}i0`,
    assetKind: 'inscription',
    displayName: 'Doginal #1',
    ticker: null,
    decimals: 0,
    quantityAtomic: '1',
    authorityId: 'ord-dogecoin',
    unreadProtocols: ['dunes', 'drc20'],
  }),
  [`/api/v1/universe/transactions/${ZEC_TXID}/assets`]: chainAssetSummary({
    chain: 'zcash',
    txid: ZEC_TXID,
    blockHash: ZEC_BLOCK,
    heightAtomic: '2891044',
    protocolId: 'zrunes',
    assetId: 'ZRUNE.UNIVERSE',
    assetKind: 'fungible',
    displayName: 'ZRUNE UNIVERSE',
    ticker: 'ZRUNE',
    // Divisibility this authority does not state, so the panel shows the true
    // digits labelled as smallest units rather than a scaled figure.
    decimals: null,
    quantityAtomic: '2500000000',
    authorityId: 'index-zrunes',
    unreadProtocols: [],
  }),
  [`/api/v1/dogecoin/tx/${DOGE_TXID}`]: dogecoinTransaction(),
  [`/api/v1/zcash/tx/${ZEC_TXID}`]: zcashTransaction(),

  [`/api/v1/dogecoin/block/${DOGE_BLOCK}`]: {
    chain: 'dogecoin',
    network: 'mainnet',
    block: {
      hash: DOGE_BLOCK,
      heightAtomic: '5623038',
      confirmationsAtomic: '3',
      sizeBytesAtomic: '41882',
      time: '2026-08-29T04:02:00.000Z',
      previousBlockHash: '9c3e7a1b5d9f2064c8e2a6d0f4b8c2e6a0d4f8b2c6e0a4d8f2b6c0e4a8d2f6b0',
      nextBlockHash: null,
      merkleRoot: '2f6b0d4a8c2e6f0b4d8a2c6e0f4b8d2a6c0e4f8b2d6a0c4e8f2b6d0a4c8e2f6b',
      versionAtomic: '6422788',
      nonce: '0',
      bits: '1a0f2b8c',
      difficulty: '52418844.4218',
      transactionCountAtomic: '112',
    },
    pagination: { pageAtomic: '1', totalPagesAtomic: '3', itemsOnPageAtomic: '50' },
    txids: [DOGE_TXID],
  },

  [`/api/v1/dogecoin/address/${DOGE_ADDRESS}`]: {
    chain: 'dogecoin',
    network: 'mainnet',
    address: DOGE_ADDRESS,
    balanceAtomic: '1284460000000',
    totalReceivedAtomic: '9930000000000',
    totalSentAtomic: '8645540000000',
    unconfirmedBalanceAtomic: '0',
    unconfirmedTransactionsAtomic: '0',
    transactionCountAtomic: '318',
    historicalTransactionCountAtomic: '318',
    pagination: { pageAtomic: '1', totalPagesAtomic: '7', itemsOnPageAtomic: '50' },
    txids: [DOGE_TXID],
    utxos: [
      { txid: DOGE_TXID, voutAtomic: '1', valueAtomic: '74886600000', heightAtomic: '5623038', confirmationsAtomic: '3', address: DOGE_ADDRESS, lockTimeAtomic: '0', coinbase: false },
      { txid: DOGE_BLOCK, voutAtomic: '0', valueAtomic: '1209573400000', heightAtomic: '5620112', confirmationsAtomic: '2929', address: DOGE_ADDRESS, lockTimeAtomic: '0', coinbase: false },
    ],
  },

  // The asset-holdings view the address page requests beside the base view:
  // one output carrying a dune, one proven empty, a DRC-20 ledger balance at
  // address level, and aggregates that never double count the two sections.
  [`/api/v1/dogecoin/address/${DOGE_ADDRESS}/holdings`]: {
    schemaVersion: 'universe-address-holdings-v1',
    chain: 'dogecoin',
    network: 'mainnet',
    address: DOGE_ADDRESS,
    utxos: [
      {
        outpoint: `${DOGE_TXID}:1`, txid: DOGE_TXID, vout: 1, valueAtomic: '74886600000',
        address: DOGE_ADDRESS, heightAtomic: '5623038', confirmationsAtomic: '3',
        assets: {
          positions: [
            {
              outpoint: `${DOGE_TXID}:1`, vout: 1, valueSatsAtomic: '74886600000',
              asset: { protocolId: 'dunes', assetId: 'VERY•MUCH•DUNE', displayName: 'VERY•MUCH•DUNE', ticker: '▪', assetKind: 'fungible', decimals: 8 },
              quantityAtomic: '90000000000', ownerAddress: DOGE_ADDRESS, state: 'active',
              evidence: { authorityId: 'ord-dogecoin', protocolId: 'dunes', releaseSha: 'ord-dogecoin-0.19', schemaVersion: 'ord-dogecoin-json-api', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' }, checkedAt: '2026-08-29T04:05:00.000Z' },
            },
          ],
          coverage: 'complete',
          coveredProtocolIds: ['doginals', 'dunes', 'drc20'],
        },
      },
      {
        outpoint: `${DOGE_BLOCK}:0`, txid: DOGE_BLOCK, vout: 0, valueAtomic: '1209573400000',
        address: DOGE_ADDRESS, heightAtomic: '5620112', confirmationsAtomic: '2929',
        assets: { positions: [], coverage: 'proven-empty', coveredProtocolIds: ['doginals', 'dunes', 'drc20'] },
      },
    ],
    addressLevelBalances: [
      {
        asset: { protocolId: 'drc20', assetId: 'dogi', ticker: 'dogi', assetKind: 'fungible', decimals: 18 },
        quantityAtomic: '2500000000000000000000',
        availableAtomic: '1500000000000000000000',
        transferableAtomic: '1000000000000000000000',
        decimals: 18,
        semantics: 'drc20-address-ledger',
        evidence: { authorityId: 'ord-dogecoin', protocolId: 'drc20', releaseSha: 'ord-dogecoin-0.19', schemaVersion: 'ord-dogecoin-json-api', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' }, checkedAt: '2026-08-29T04:05:00.000Z' },
      },
    ],
    aggregateHoldings: [
      {
        asset: { protocolId: 'dunes', assetId: 'VERY•MUCH•DUNE', displayName: 'VERY•MUCH•DUNE', ticker: '▪', assetKind: 'fungible', decimals: 8 },
        quantityAtomic: '90000000000',
        utxoCountAtomic: '1',
        source: 'utxo-bound',
      },
    ],
    paging: { limitAtomic: '100', offsetAtomic: '0', returnedAtomic: '2', totalUtxoCountAtomic: '2', hasMore: false },
    checkpoint: { chain: 'dogecoin', network: 'mainnet', heightAtomic: '5623041', blockHash: DOGE_BLOCK, reorgEpoch: '0', observedAt: '2026-08-29T04:05:00.000Z' },
    sourceEvidence: [],
    complete: true,
    unknownAttachmentCount: 0,
    outOfCoverageCount: 0,
  },

  // A real Zcash block, exactly as production returned it. The transaction
  // list is kept whole: trimming it left the page saying page 1 of 1 over
  // four of the seventeen ids the same response counts, which is a false
  // claim of completeness in a screenshot. Zcash puts the block's
  // fields at the top level, in snake_case, with a unix time and an
  // offset-counted transaction list, and none of that is the Dogecoin shape
  // above. Written from a real response, because the page shipped as a field
  // dump on exactly this difference.
  //
  // This block carries one Zerdinal, so it also exercises the path that names
  // the lists the page has no reading for. A block with all of them empty
  // would have left that path unrendered by anything.
  [`/api/v1/zcash/block/${ZEC_BLOCK}`]: {
    "schemaVersion": "zcash-metaprotocols-api-v1",
    "network": "mainnet",
    "checkpoint": {
      "height": "3464740",
      "hash": "000000000027615ceabc9b72fe71165b65a726b7c8b6cdc49552bedeefe70033"
    },
    "coverage": {
      "scannedHeight": "3464740",
      "networkHeight": "3464742",
      "blocksBehindNetwork": "2",
      "nodeSynced": true,
      "verificationProgress": 0.9999994227564419,
      "chainComplete": true
    },
    "height": "3132356",
    "hash": "00000000004db04aba335b14021f8dd4fa02a0a954edad7da547c3a4fd917141",
    "prev_hash": "0000000000404690d08f1b4d51cbd29b629dcf69575477aebb0b8be1e684622c",
    "time": "1762955823",
    "tx_count": "17",
    "transactions": {
      "total": "17",
      "offset": "0",
      "limit": "50",
      "items": [
        "c7b1b83c597564f17d3a1e85569f15766e9ec41e8bcb98b80c16cabe8d906efa",
        "7af7c97b40057e4bd66a060b590a2974364757bac236aa954a311f0565c844ad",
        "c8629f9c0929e99d16e8848f62ec05f2fc6a8c0c6db8f90db242e89979600b05",
        "1c85153ef3707e601ff095167d54c4b7dd396c240647828524adbc1518a0fa2a",
        "385f7a1bfd45b9fc4a79ef110a3144086a51ec0755c92acb473184af2ea38fe7",
        "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7",
        "5380b950889eb9b9635cd4ae317b9222e78a773b7e96951df436f5a0163fa5e0",
        "056c95bdf6858cd66f7cad716695342a21df4c359b75606b3ba70216a9d7b82e",
        "ecee360011f2866c552e4c3fdb2d183d85fd68b05332d76959531a1791af2b6d",
        "220f8d2ddb34705808df739a4e08b2d88c0edcc9d012178ba7acb9ff62b49972",
        "8cf2bd26da6b319647e31ea2a2ac686ad2541d1af1716842cfacb8d9c61f3803",
        "e3215cff08b36d0dcfc118ff41b8cf18b51ba9b16554a164866e6f4ab1a0c53e",
        "a88f237bbc8a8035d94c0ebd559cd5b079eddc9f844f241e8c074290826d6f01",
        "a27482dcbda2bdb279fcea415bc5ba0cf6e776de5411e58fed32a4c3703dfbfc",
        "a73ad0cf234164acd70a2fa681dbb0efd2379f2d9ab305e292ff649a25515065",
        "1e8ecb2cd0a20057f838877706d8524ab488b9ac0dd5949ad8e0cc8c6b3444cf",
        "bd1b547d9c803caff668b8b2801714f0894560156a6923048c71be650416816a"
      ],
      "has_more": false
    },
    "inscription_count": "1",
    "inscriptions": [
      {
        "id": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7i0",
        "sequence": "1",
        "content_type": "text/plain",
        "content_length": "15",
        "content_hash": "cc24bb0eb02674e155c2fe8a9e5ee33291e3f3b244cc4f33851c3294acd9d814",
        "genesis_height": "3132356",
        "genesis_txid": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7",
        "completion_txid": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7",
        "completion_height": "3132356",
        "owner_address": "t1Yidqtcf4FeDzbZi4EBZkn84HyS9sypqWU",
        "outpoint": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7:0",
        "family": "zordinals-legacy",
        "state": "confirmed",
        "total_pieces": "1",
        "pieces_found": "1",
        "complete": true,
        "terminal_txid": null,
        "collection_slug": null
      }
    ],
    "envelopes": [
      {
        "txid": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7",
        "vin_index": "0",
        "family": "zordinals-legacy",
        "total_pieces": "1",
        "piece_count": "1",
        "malformed_reason": null
      }
    ],
    "events": [
      {
        "inscription_id": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7i0",
        "event": "inscribed",
        "txid": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7",
        "to_address": "t1Yidqtcf4FeDzbZi4EBZkn84HyS9sypqWU",
        "outpoint": "219cadf573630d346484043ab12c1199a78730036852870872eeee682f3496d7:0"
      }
    ],
    "zrune_events": [],
    "chain": "zcash"
  },

  // The Zcash address holdings view: a ZRune on one output with its own
  // divisibility, a Zerdinal on another, one unscanned output that must not
  // read as empty, and ZRC-20 ledger balances at address level.
  [`/api/v1/zcash/address/${ZEC_ADDRESS}/holdings`]: {
    schemaVersion: 'universe-address-holdings-v1',
    chain: 'zcash',
    network: 'mainnet',
    address: ZEC_ADDRESS,
    utxos: [
      {
        outpoint: 'e642bab049488871a307aff5a46be789b374858dfa7163e33ddff27c76e80438:0',
        txid: 'e642bab049488871a307aff5a46be789b374858dfa7163e33ddff27c76e80438',
        vout: 0, valueAtomic: '125522000', address: ZEC_ADDRESS,
        assets: {
          positions: [
            {
              outpoint: 'e642bab049488871a307aff5a46be789b374858dfa7163e33ddff27c76e80438:0',
              vout: 0, valueSatsAtomic: '125522000',
              asset: { protocolId: 'zrunes', assetId: '2107254:1', displayName: 'ZCASH•FOREVER', ticker: 'Ⓩ', assetKind: 'fungible', decimals: 2 },
              quantityAtomic: '1500000', ownerAddress: ZEC_ADDRESS, state: 'active',
              evidence: { authorityId: 'index-zcash-metaprotocols', protocolId: 'zrunes', releaseSha: 'index-zcash-metaprotocols', schemaVersion: 'zcash-metaprotocols-api-v1', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'zcash', network: 'mainnet', heightAtomic: '3464734', blockHash: '0000000000645e18fd55f18a5b2681f0becdc180d14d35a730875c4dc66add1a', reorgEpoch: '0', observedAt: '2026-08-30T00:00:00.000Z' }, checkedAt: '2026-08-30T00:00:00.000Z' },
            },
          ],
          coverage: 'complete',
          coveredProtocolIds: ['zerdinals', 'zrunes', 'zrc721'],
        },
      },
      {
        outpoint: '44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150e:0',
        txid: '44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150e',
        vout: 0, valueAtomic: '125015000', address: ZEC_ADDRESS,
        assets: {
          positions: [
            {
              outpoint: '44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150e:0',
              vout: 0, valueSatsAtomic: '125015000',
              asset: { protocolId: 'zerdinals', assetId: '44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150ei0', assetKind: 'inscription' },
              ownerAddress: ZEC_ADDRESS, state: 'active',
              evidence: { authorityId: 'index-zcash-metaprotocols', protocolId: 'zerdinals', releaseSha: 'index-zcash-metaprotocols', schemaVersion: 'zcash-metaprotocols-api-v1', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'zcash', network: 'mainnet', heightAtomic: '3464734', blockHash: '0000000000645e18fd55f18a5b2681f0becdc180d14d35a730875c4dc66add1a', reorgEpoch: '0', observedAt: '2026-08-30T00:00:00.000Z' }, checkedAt: '2026-08-30T00:00:00.000Z' },
            },
          ],
          coverage: 'complete',
          coveredProtocolIds: ['zerdinals', 'zrunes', 'zrc721'],
        },
      },
      {
        outpoint: '69fb0df1609d51da8f8526bf28fd7d92213461609811e3e119cc88623e93e5a5:0',
        txid: '69fb0df1609d51da8f8526bf28fd7d92213461609811e3e119cc88623e93e5a5',
        vout: 0, valueAtomic: '125176000', address: ZEC_ADDRESS,
        // An output the scanner has not reached: unknown, never empty.
        assets: { positions: [], coverage: 'unscanned', coveredProtocolIds: ['zerdinals', 'zrunes', 'zrc721'] },
      },
    ],
    addressLevelBalances: [
      {
        asset: { protocolId: 'zrc20', assetId: 'zord:zero', ticker: 'ZERO', assetKind: 'fungible', decimals: 8 },
        quantityAtomic: '4200000000',
        availableAtomic: '4200000000',
        transferableAtomic: '0',
        decimals: 8,
        semantics: 'zrc20-zord-ledger',
        evidence: { authorityId: 'index-zcash-metaprotocols', protocolId: 'zrc20', releaseSha: 'index-zcash-metaprotocols', schemaVersion: 'zcash-metaprotocols-api-v1', coverage: 'complete', negativeCompleteness: true, checkpoint: { chain: 'zcash', network: 'mainnet', heightAtomic: '3464734', blockHash: '0000000000645e18fd55f18a5b2681f0becdc180d14d35a730875c4dc66add1a', reorgEpoch: '0', observedAt: '2026-08-30T00:00:00.000Z' }, checkedAt: '2026-08-30T00:00:00.000Z' },
      },
    ],
    aggregateHoldings: [
      {
        asset: { protocolId: 'zerdinals', assetId: '44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150ei0', assetKind: 'inscription' },
        quantityAtomic: '1', utxoCountAtomic: '1', source: 'utxo-bound',
      },
      {
        asset: { protocolId: 'zrunes', assetId: '2107254:1', displayName: 'ZCASH•FOREVER', ticker: 'Ⓩ', assetKind: 'fungible', decimals: 2 },
        quantityAtomic: '1500000', utxoCountAtomic: '1', source: 'utxo-bound',
      },
    ],
    paging: { limitAtomic: '100', offsetAtomic: '0', returnedAtomic: '3', totalUtxoCountAtomic: '3', hasMore: false },
    checkpoint: { chain: 'zcash', network: 'mainnet', heightAtomic: '3464734', blockHash: '0000000000645e18fd55f18a5b2681f0becdc180d14d35a730875c4dc66add1a', reorgEpoch: '0', observedAt: '2026-08-30T00:00:00.000Z' },
    sourceEvidence: [],
    complete: false,
    unknownAttachmentCount: 1,
    outOfCoverageCount: 0,
  },

  // A Zcash address, as production returned it, with the unspent output list
  // and the history trimmed. The balance is nested and in snake_case, the
  // history counts from an offset, and an unspent output states its index as a
  // number. Read against the Dogecoin names this page showed an identifier, no
  // balance at all, and a table of unspent outputs with every amount blank.
  [`/api/v1/zcash/address/${ZEC_ADDRESS}`]: {
    "schemaVersion": "zcash-metaprotocols-api-v1",
    "network": "mainnet",
    "checkpoint": {
      "height": "3464734",
      "hash": "0000000000645e18fd55f18a5b2681f0becdc180d14d35a730875c4dc66add1a"
    },
    "coverage": {
      "scannedHeight": "3464734",
      "networkHeight": "3464734",
      "blocksBehindNetwork": "0",
      "nodeSynced": true,
      "verificationProgress": 0.9999997113775545,
      "chainComplete": true
    },
    "address": "t1SEgZvXCu3ceE42qrq5pCeSq7HbLjX8NJv",
    "address_type": "transparent",
    "publicly_observable": true,
    "balance": {
      "confirmed_zatoshis": "1251345400",
      "received_zatoshis": "920300177805"
    },
    "utxos": [
      {
        "txid": "e642bab049488871a307aff5a46be789b374858dfa7163e33ddff27c76e80438",
        "vout": 0,
        "valueZatoshis": "125522000",
        "scriptPubKey": "76a9145bbd8cad40c669b9ef2a5b7b2fbedbe9f74d7bea88ac"
      },
      {
        "txid": "44b60d006a4197f81385da1718eeddb5be23fdfdaa45553f0cae97766f2e150e",
        "vout": 0,
        "valueZatoshis": "125015000",
        "scriptPubKey": "76a9145bbd8cad40c669b9ef2a5b7b2fbedbe9f74d7bea88ac"
      },
      {
        "txid": "69fb0df1609d51da8f8526bf28fd7d92213461609811e3e119cc88623e93e5a5",
        "vout": 0,
        "valueZatoshis": "125176000",
        "scriptPubKey": "76a9145bbd8cad40c669b9ef2a5b7b2fbedbe9f74d7bea88ac"
      }
    ],
    "transactions": {
      "total": "8945",
      "offset": "0",
      "limit": "50",
      "items": [
        "73c47124313064d13e53b921857de4d57ac45e3e712b97233a2b38092f39ffbf",
        "8dc93dfbc11a54d0a71488e6ba5193216018ef289a3e2f4ea8f115bab03011f6",
        "983ac6acd606a66b0c948ce14455b0d35c5465100bba275a78c171dbf9a91ccc",
        "33ca5b4e93fde681a9b263b588398a2623b3198a8a89cf7815d773f235a80ffe"
      ],
      "has_more": true
    },
    "privacy_notice": "This page covers only publicly observable transparent activity and does not reveal shielded or Unified Address history.",
    "chain": "zcash"
  },

  // The pending lists carry whole transaction envelopes, one per entry, which
  // is what the live API returns. They were summary rows here until the real
  // payloads were read, and the difference matters: a list of envelopes is
  // rendered as transactions, a list of summary rows falls through to the
  // generic table, and only one of those is what production does.
  '/api/v1/dogecoin/mempool': {
    snapshot: {
      chain: 'dogecoin',
      network: 'mainnet',
      snapshotId: 'snap-4812',
      sequenceAtomic: '148201',
      observedAt: new Date(Date.now() - 9_000).toISOString(),
      completeness: 'complete',
    },
    transactions: [
      pendingDogecoinTransaction(DOGE_TXID, '113400000', '486', '2026-08-29T05:03:00.000Z'),
      pendingDogecoinTransaction(DOGE_BLOCK, '50000000', '225', '2026-08-29T05:03:41.000Z'),
    ],
  },

  // Zcash reports the fee a pending transaction pays whatever its shielded
  // structure, together with the ZIP-317 logical actions that fee is measured
  // against and the rule in force. The page shows both.
  '/api/v1/zcash/mempool': {
    snapshot: {
      chain: 'zcash',
      network: 'mainnet',
      snapshotId: 'snap-2210',
      sequenceAtomic: '22104',
      observedAt: new Date(Date.now() - 14_000).toISOString(),
      completeness: 'partial',
    },
    transactions: [zcashTransaction()],
  },

  // As the live service answers, 26 December 2026.
  '/api/v1/dogecoin/protocols': {"chain": "dogecoin", "network": "mainnet", "items": [{"schemaVersion": "universe-explorer-protocol-v1", "id": "doginals", "aliases": ["doginal"], "displayName": "Doginals", "shortName": "Doginals", "family": "OTHER", "chain": "dogecoin", "networks": ["mainnet"], "icon": "protocol-doginals", "visualToken": "protocol-doginals", "implementedReadOperations": ["registry", "chain-list", "chain-detail"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail"], "releaseStatus": "BLOCKED", "indexerAuthority": "ord-dogecoin", "coverage": "unknown"}, {"schemaVersion": "universe-explorer-protocol-v1", "id": "drc20", "aliases": ["drc-20"], "displayName": "DRC-20", "shortName": "DRC-20", "family": "OTHER", "chain": "dogecoin", "networks": ["mainnet"], "icon": "protocol-drc20", "visualToken": "protocol-drc20", "implementedReadOperations": ["registry", "chain-list", "chain-detail", "holders"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail", "holders"], "releaseStatus": "BLOCKED", "indexerAuthority": "ord-dogecoin", "coverage": "unknown"}, {"schemaVersion": "universe-explorer-protocol-v1", "id": "tap_doge", "aliases": ["tap-on-doge", "doge-tap", "tap-doge"], "displayName": "TAP on Doge", "shortName": "Doge TAP", "family": "OTHER", "chain": "dogecoin", "networks": ["mainnet"], "icon": "protocol-tap-doge", "visualToken": "protocol-tap-doge", "implementedReadOperations": ["registry", "activity", "chain-list", "chain-detail", "holders", "events"], "authorizedReadOperations": ["registry", "activity", "chain-list", "chain-detail", "holders", "events"], "releaseStatus": "BLOCKED", "indexerAuthority": "index-doge-tap", "coverage": "unknown"}, {"schemaVersion": "universe-explorer-protocol-v1", "id": "dunes", "aliases": [], "displayName": "Dunes", "shortName": "Dunes", "family": "OTHER", "chain": "dogecoin", "networks": ["mainnet"], "icon": "protocol-dunes", "visualToken": "protocol-dunes", "implementedReadOperations": ["registry", "chain-list", "chain-detail"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail"], "releaseStatus": "BLOCKED", "indexerAuthority": "ord-dogecoin", "coverage": "unknown"}], "confirmedHistory": {"chain": "dogecoin", "network": "mainnet", "configured": true, "configurationFailure": null, "state": "ready", "lastAttemptAt": "2026-12-26T11:19:39.044Z", "lastSuccessAt": "2026-12-26T11:19:39.044Z", "lastFailureKind": null, "tip": {"heightAtomic": "6514479", "blockHash": "5bcf8b4bf61bb27aa407366bc2a2f5d37cd7e057896b90d7d2e87a696ef14f64", "observedAt": "2026-12-26T11:19:39.044Z"}, "indexCheckpoint": {"heightAtomic": "6514479", "blockHash": null, "observedAt": "2026-12-26T11:19:39.044Z"}, "initialSync": false, "mempoolInSync": true, "release": {"version": "universe-doge-history", "gitCommit": "local"}, "reads": {"observedAt": "2026-12-26T11:18:59.051Z", "lastSuccessAt": "2026-12-26T11:17:49.051Z", "lastFailureKind": "unavailable", "failedRead": "address", "confirmedLastSuccessAt": "2026-12-26T11:18:59.051Z", "confirmedLastFailureKind": null, "addressLastSuccessAt": "2026-12-26T11:17:49.051Z", "addressLastFailureKind": "unavailable", "heightAtomic": "6514479", "block": true, "transaction": true, "address": false, "utxo": null}}, "mempool": {"chain": "dogecoin", "network": "mainnet", "configured": true, "configurationFailure": null, "running": true, "lastAttemptAt": "2026-12-26T11:19:39.351Z", "lastSuccessAt": "2026-12-26T11:19:09.351Z", "lastFailureKind": null, "snapshot": {"chain": "dogecoin", "network": "mainnet", "snapshotId": "dogecoin-mainnet-28bff55e556bc19ec7dd4ff9a76a1ea0", "sequenceAtomic": "412064", "tip": {"heightAtomic": "6514479", "blockHash": "5bcf8b4bf61bb27aa407366bc2a2f5d37cd7e057896b90d7d2e87a696ef14f64", "observedAt": "2026-12-26T11:19:39.351Z"}, "initialBlockDownload": false, "observedAt": "2026-12-26T11:19:39.351Z", "completeness": "partial"}}, "protocolAuthority": {"chain": "dogecoin", "network": "mainnet", "configured": true, "state": "ready", "lastAttemptAt": "2026-12-26T11:19:39.034Z", "lastSuccessAt": "2026-12-26T11:19:39.034Z", "lastFailureKind": null, "checkpoint": {"heightAtomic": "5626925", "blockHash": "7fbc086ea6e10cdad98f478a580d026eb11d68911d00a2293c7ea0d2c784769a", "observedAt": "2026-12-26T11:19:39.034Z"}, "capabilities": {"doginals": true, "drc20": false, "dunes": false, "transactions": false, "sats": false, "drc20Decisions": false}, "authorityNetwork": "mainnet", "authorityId": "ord-dogecoin"}, "dogeTapAuthority": {"chain": "dogecoin", "network": "mainnet", "configured": true, "configurationFailure": null, "state": "unavailable", "lastAttemptAt": "2026-12-26T11:19:39.036Z", "lastSuccessAt": null, "lastFailureKind": "transport", "authorityId": "index-doge-tap", "sourceId": null, "coverage": null, "pendingCoverage": null, "reorgCoverage": null, "sourceSequenceAtomic": null, "initialScanComplete": null, "quarantinedRecordCountAtomic": null, "release": null}},

  // As the live service answers, 26 December 2026.
  '/api/v1/zcash/protocols': {"chain": "zcash", "network": "mainnet", "items": [{"schemaVersion": "universe-explorer-protocol-v1", "id": "zerdinals", "aliases": ["universe-zerdinals"], "displayName": "Zerdinals", "shortName": "Zerdinals", "family": "OTHER", "chain": "zcash", "networks": ["mainnet"], "icon": "protocol-zerdinals", "visualToken": "protocol-zerdinals", "implementedReadOperations": ["registry", "chain-list", "chain-detail"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail"], "releaseStatus": "VERIFIED READ ONLY", "indexerAuthority": "index-zcash-metaprotocols", "coverage": "complete"}, {"schemaVersion": "universe-explorer-protocol-v1", "id": "zrunes", "aliases": [], "displayName": "ZRunes", "shortName": "zRunes", "family": "OTHER", "chain": "zcash", "networks": ["mainnet"], "icon": "protocol-zrunes", "visualToken": "protocol-zrunes", "implementedReadOperations": ["registry", "chain-list", "chain-detail"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail"], "releaseStatus": "VERIFIED READ ONLY", "indexerAuthority": "index-zcash-metaprotocols", "coverage": "complete"}, {"schemaVersion": "universe-explorer-protocol-v1", "id": "zrc20", "aliases": [], "displayName": "ZRC-20", "shortName": "ZRC-20", "family": "OTHER", "chain": "zcash", "networks": ["mainnet"], "icon": "protocol-zrc20", "visualToken": "protocol-zrc20", "implementedReadOperations": ["registry", "chain-list", "chain-detail"], "authorizedReadOperations": ["registry", "chain-list", "chain-detail"], "releaseStatus": "VERIFIED READ ONLY", "indexerAuthority": "index-zcash-metaprotocols", "coverage": "complete"}], "status": {"network": "mainnet", "statusObservedAt": "2026-12-26T11:19:45.459Z", "nodeObservedAt": "2026-12-26T11:19:43.333Z", "nodeTip": {"heightAtomic": "3717229", "blockHash": "0000000000672779e36b746472bd744de8886c66085e20fdcdec5ca8605268d1", "observedAt": "2026-12-26T11:19:43.333Z"}, "mempoolLastFailureKind": null, "configured": true, "configurationFailure": null, "state": "ready", "running": false, "lastAttemptAt": "2026-12-26T11:19:45.459Z", "lastSuccessAt": "2026-12-26T11:19:45.459Z", "lastFailureKind": null, "snapshot": {"network": "mainnet", "snapshotId": "zcash-05ffb2474e2397ed6f7445da1b5342cf56fa881c", "sequenceAtomic": "1154537", "tip": {"heightAtomic": "3717229", "blockHash": "0000000000672779e36b746472bd744de8886c66085e20fdcdec5ca8605268d1", "observedAt": "2026-12-26T11:19:43.333Z"}, "initialBlockDownload": false, "completeness": "complete", "transactionCountAtomic": "2", "hydratedCountAtomic": "1", "observedAt": "2026-12-26T11:19:43.333Z"}, "confirmedCoverage": "complete", "confirmedLagBlocksAtomic": "1", "scanComplete": true, "chainComplete": true, "nodeSynced": true, "protocolQualification": "qualified", "checkpoint": {"heightAtomic": "3717229", "blockHash": "0000000000672779e36b746472bd744de8886c66085e20fdcdec5ca8605268d1", "observedAt": "2026-12-26T11:19:45.459Z"}, "reads": {"observedAt": "2026-12-26T11:19:35.493Z", "lastSuccessAt": "2026-12-26T11:09:24.585Z", "lastFailureKind": "unavailable", "failedRead": "address", "confirmedLastSuccessAt": "2026-12-26T11:19:35.493Z", "confirmedLastFailureKind": null, "addressLastSuccessAt": "2026-12-26T11:09:24.585Z", "addressLastFailureKind": "unavailable", "heightAtomic": "3717229", "block": true, "transaction": true, "address": null, "utxo": null}}},

  '/api/v1/dogecoin/protocols/drc20': {
    chain: 'dogecoin',
    network: 'mainnet',
    items: [
      { tick: 'doge', supplyAtomic: '100000000000', mintedAtomic: '100000000000', holdersAtomic: '18422', deployHeightAtomic: '4610221' },
      { tick: 'wow', supplyAtomic: '21000000', mintedAtomic: '18400000', holdersAtomic: '2044', deployHeightAtomic: '4812009' },
      { tick: 'such', supplyAtomic: '5000000', mintedAtomic: '5000000', holdersAtomic: '891', deployHeightAtomic: '4901884' },
    ],
    cursor: '3',
    completeness: 'complete',
  },

  // The ZRC-20 list and one token. Each item carries its ledger twice, under
  // two rulesets that are allowed to disagree, and the divergence summary.
  '/api/v1/zcash/protocols/zrc20': zrc20Envelope({
    total: '159',
    limit: '50',
    offset: '0',
    items: [
      zrc20DivergingToken(),
      zrc20Token('ZATS'),
      zrc20Token('ZILL', { decimals: '0' }),
    ],
  }),
  [`/api/v1/zcash/protocols/zrc20/${ZEC_ZRC20}`]: zrc20Envelope(zrc20DivergingToken()),

  // The dune catalog: one open mint, one closed with no symbol, and one with
  // zero divisibility so an unshifted quantity is on the page deliberately.
  '/api/v1/dogecoin/protocols/dunes': dogeDuneEnvelope({
    totalCountAtomic: '3',
    nextCursor: null,
    dunes: [
      dogeDune('SUCH•WOW•DUNE', DOGE_DUNE_ID),
      dogeDune('BARE•DUNE', '5084001:0', { symbol: null, mintable: false }),
      dogeDune('WHOLE•THINGS', '5084002:0', { divisibilityAtomic: '0', supplyAtomic: '21000' }),
    ],
  }),
  [`/api/v1/dogecoin/protocols/dunes/${DOGE_DUNE_ID}`]: dogeDuneEnvelope({
    dune: dogeDune('SUCH•WOW•DUNE', DOGE_DUNE_ID),
  }),

  // The pending set grouped under each chain's own fee rules. Dogecoin's is
  // an ordering per kilobyte with an overflow bucket holding what could not
  // be priced; Zcash's are ZIP-317 tiers with no ordering claimed.
  '/api/v1/dogecoin/candidate-buckets': {
    schemaVersion: 'universe-candidate-buckets-v1',
    chain: 'dogecoin',
    network: 'mainnet',
    snapshotId: 'dogecoin-mainnet-buckets',
    sequenceAtomic: '19',
    observedAt: new Date(Date.now() - 9_000).toISOString(),
    tip: { heightAtomic: '5623041', blockHash: DOGE_BLOCK, observedAt: new Date(Date.now() - 9_000).toISOString() },
    completeness: 'partial',
    semantics: 'ordered-by-fee-policy',
    feeModel: { kind: 'fee-per-kilobyte', unit: 'koinu/kB', minRelayFeeAtomicPerKb: '100000' },
    capacity: { maxBlockSizeBytesAtomic: '1000000', minerSoftCapBytesAtomic: null, targetBlockSecondsAtomic: '60' },
    buckets: [
      {
        indexAtomic: '0', txCountAtomic: '412', totalSizeBytesAtomic: '981220',
        totalFeesAtomic: '10981220000', medianFeeDecimal: '11190476.19',
        feeQuantilesDecimal: ['1000000', '2600000', '5200000', '8400000', '11100000', '16400000', '24800000', '104000000'],
        fillDecimal: '0.981', overflow: false, unknownFeeCountAtomic: '0',
      },
      {
        indexAtomic: '1', txCountAtomic: '188', totalSizeBytesAtomic: '412008',
        totalFeesAtomic: '482008000', medianFeeDecimal: '1160000',
        feeQuantilesDecimal: ['100000', '220000', '460000', '780000', '1160000', '1520000', '2100000', '2600000'],
        fillDecimal: '0.412', overflow: false, unknownFeeCountAtomic: '0',
      },
      {
        indexAtomic: '2', txCountAtomic: '44', totalSizeBytesAtomic: '96110',
        totalFeesAtomic: null, medianFeeDecimal: '100000',
        feeQuantilesDecimal: ['100000', '100000', '100000', '100000', '100000', '100000', '100000', '100000'],
        fillDecimal: '0.096', overflow: true, unknownFeeCountAtomic: '9',
      },
    ],
    disclosures: ['ordered-not-a-forecast', 'packs-consensus-limit', 'unknown-fees-not-placed'],
  },
  '/api/v1/zcash/candidate-buckets': {
    schemaVersion: 'universe-candidate-buckets-v1',
    chain: 'zcash',
    network: 'mainnet',
    snapshotId: 'zcash-buckets',
    sequenceAtomic: '22105',
    observedAt: new Date(Date.now() - 9_000).toISOString(),
    tip: { heightAtomic: '3464729', blockHash: ZEC_BLOCK, observedAt: new Date(Date.now() - 9_000).toISOString() },
    completeness: 'complete',
    semantics: 'zip317-eligibility-tiers',
    feeModel: { kind: 'zip-317', unit: 'zatoshi/logical-action', revisionAtomic: '1', marginalFeeAtomic: '5000', graceActionsAtomic: '2', unpaidActionLimitAtomic: null },
    capacity: { maxBlockSizeBytesAtomic: '2000000', minerSoftCapBytesAtomic: null, targetBlockSecondsAtomic: '75' },
    buckets: [
      {
        indexAtomic: '0', txCountAtomic: '9', totalSizeBytesAtomic: '18420',
        totalFeesAtomic: '191500', medianFeeDecimal: '5000',
        feeQuantilesDecimal: ['5000', '5000', '5000', '5000', '5000', '5250', '6100', '7500'],
        fillDecimal: '0.009', overflow: false, unknownFeeCountAtomic: '0',
        tier: 'paid', logicalActionsAtomic: '37',
      },
      {
        indexAtomic: '1', txCountAtomic: '2', totalSizeBytesAtomic: '3100',
        totalFeesAtomic: '4000', medianFeeDecimal: '666.666',
        feeQuantilesDecimal: ['500', '666.666', null, null, null, null, null, null],
        fillDecimal: '0.001', overflow: false, unknownFeeCountAtomic: '0',
        tier: 'unpaid', logicalActionsAtomic: '6',
      },
      {
        indexAtomic: '2', txCountAtomic: '1', totalSizeBytesAtomic: '2100',
        totalFeesAtomic: null, medianFeeDecimal: null,
        feeQuantilesDecimal: [null, null, null, null, null, null, null, null],
        fillDecimal: '0.001', overflow: false, unknownFeeCountAtomic: '1',
        tier: 'fee-unknown', logicalActionsAtomic: '4',
      },
    ],
    disclosures: ['zip317-random-selection', 'shielded-fee-unknown', 'unpaid-admission-not-modeled'],
  },

  // The dashboard data families behind the chain dashboard, mining, and
  // charts pages. Function declarations hoist, so the builders live at the
  // bottom of this file with the other helpers.
  '/api/v1/dogecoin/dashboard': dashboardFixture('dogecoin'),
  '/api/v1/zcash/dashboard': dashboardFixture('zcash'),
  '/api/v1/dogecoin/blocks/recent': recentBlocksFixture('dogecoin'),
  '/api/v1/zcash/blocks/recent': recentBlocksFixture('zcash'),
  '/api/v1/dogecoin/fees': feesFixture('dogecoin'),
  '/api/v1/zcash/fees': feesFixture('zcash'),
  '/api/v1/dogecoin/mining': miningSummaryFixture('dogecoin'),
  '/api/v1/zcash/mining': miningSummaryFixture('zcash'),
  '/api/v1/dogecoin/mining/pools': miningPoolsFixture('dogecoin'),
  '/api/v1/zcash/mining/pools': miningPoolsFixture('zcash'),
  ...chartSeriesFixtures('dogecoin'),
  ...chartSeriesFixtures('zcash'),
  // Assets & Protocol Activity for the two chain block pages.
  //
  // Unregistered, so both panels rendered their error state and the capture
  // gate failed the routes on unmatched requests. Each summary reports only
  // what the other fixtures already prove for that block. Dogecoin: the
  // Doginal inscribed by DOGE_TXID and the dune balance on the same output;
  // DRC-20 is left not block-readable, so the block is partial. Zcash: the one
  // Zerdinals inscription the block payload above lists, with ZRunes and
  // ZRC-20 read and empty, so the block is complete.
  // The thumbnail the block panel shows beside the Doginal event. The overlay
  // serves inscription previews only as small raster images, so this is a real
  // 32 by 32 PNG rather than JSON.
  [`/api/v1/universe/inscriptions/${DOGE_TXID}i0/preview`]: {
    __entry: true,
    status: 200,
    contentType: 'image/png',
    response: solidPng(32, [0xc2, 0xa6, 0x33]),
  },
  ...blockAssetActivity({
    chain: 'dogecoin',
    hash: DOGE_BLOCK,
    height: '5623038',
    transactions: '112',
    protocols: [
      blockProtocol('doginals', 'Doginals', 'inscription', 'ord-dogecoin', ['inscribe', 'output-position']),
      blockProtocol('dunes', 'Dunes', 'fungible', 'ord-dogecoin', ['output-position']),
      { ...blockProtocol('drc20', 'DRC-20', 'fungible', null, []), releaseStatus: 'BLOCKED', state: 'not-block-readable', negativeCompleteness: false },
    ],
    events: [
      blockEvent('dogecoin', 'doginals', 'action', 'inscribe', DOGE_TXID, 1, { protocolId: 'doginals', assetId: `${DOGE_TXID}i0`, assetKind: 'inscription' }, null, [], [`${DOGE_TXID}:0`], 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', null, 'ord-dogecoin'),
      blockEvent('dogecoin', 'doginals', 'output-position', 'present-at-output', DOGE_TXID, 1, { protocolId: 'doginals', assetId: `${DOGE_TXID}i0`, assetKind: 'inscription' }, null, [], [`${DOGE_TXID}:0`], 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', null, 'ord-dogecoin'),
      blockEvent('dogecoin', 'dunes', 'output-position', 'present-at-output', DOGE_TXID, 1, { protocolId: 'dunes', assetId: 'VERY•MUCH•DUNE', displayName: 'VERY•MUCH•DUNE', ticker: '▪', assetKind: 'fungible' }, '250000000000', [], [`${DOGE_TXID}:0`], 'DPMFn6Yv9GsuTPZWCbTFmZ9UWjjjjcYfWr', null, 'ord-dogecoin'),
    ],
  }),
  ...blockAssetActivity({
    chain: 'zcash',
    hash: ZEC_BLOCK,
    height: '3132356',
    transactions: '17',
    protocols: [
      blockProtocol('zerdinals', 'Zerdinals', 'inscription', 'index-zcash-metaprotocols', ['inscribe', 'output-position']),
      blockProtocol('zrunes', 'ZRunes', 'fungible', 'index-zcash-metaprotocols', []),
      blockProtocol('zrc20', 'ZRC-20', 'fungible', 'index-zcash-metaprotocols', []),
    ],
    events: [
      blockEvent('zcash', 'zerdinals', 'action', 'inscribe', ZEC_INSCRIPTION_TXID, 5, { protocolId: 'zerdinals', assetId: `${ZEC_INSCRIPTION_TXID}i0`, assetKind: 'inscription' }, null, [], [`${ZEC_INSCRIPTION_TXID}:0`], 't1Yidqtcf4FeDzbZi4EBZkn84HyS9sypqWU', null, 'index-zcash-metaprotocols'),
      blockEvent('zcash', 'zerdinals', 'output-position', 'present-at-output', ZEC_INSCRIPTION_TXID, 5, { protocolId: 'zerdinals', assetId: `${ZEC_INSCRIPTION_TXID}i0`, assetKind: 'inscription' }, null, [], [`${ZEC_INSCRIPTION_TXID}:0`], 't1Yidqtcf4FeDzbZi4EBZkn84HyS9sypqWU', null, 'index-zcash-metaprotocols'),
    ],
  }),
  ...artFixtures(),
};

/**
 * The on-chain art the home, block, transaction and pulse pages read from the
 * gateway's `/api/v1/art` routes. Without these the matrix failed closed on
 * every page that shows art. Thumbnails are small real PNGs, so the art tiles
 * are measured with an image in them rather than an empty frame.
 */
function artFixtures() {
  const txid = '9f4a1c7e5b2d8036a1f4c9e7b3d5081a2c6e4f9b7d3a1c58e26f0b4d9a7c3e15';
  const blockHash = '00000000000000000002a7c4c1e8b7d3f9a5c2e6b0d4f8a1c5e9b3d7f1a5c9e3';
  const colours = [[0xf7, 0x93, 0x1a], [0x6d, 0x3a, 0xe0], [0x1f, 0xa8, 0x7a], [0xe0, 0x3a, 0x6d]];
  const images = colours.map((_, i) => ({ id: `${txid}i${i}`, type: 'image/png', size: 2_048 + i * 512, height: 887_412 }));
  const summary = {
    counts: { inscriptions: 9, images: images.length, runes: 2, brc20: 1, tap: 0, bitmap: 1, names: 1, text: 1, html: 0, other: 0 },
    images,
    etchings: [{ txid, name: 'UNIVERSE•SAMPLE•RUNE', symbol: 'U', height: 887_412 }],
    tokens: [{ protocol: 'brc20', tick: 'ordi', op: 'transfer', count: 3, id: `${txid}i5` }],
    mints: [{ id: '840000:3', count: 12 }],
    labels: [{ id: `${txid}i6`, protocol: 'bitmap', label: '887412.bitmap', height: 887_412 }],
    height: 887_412,
    hash: blockHash,
    txCount: 3_104,
    blocks: [{ hash: blockHash, height: 887_412, txCount: 3_104, images: images.length }],
  };
  const entries = {
    '/api/v1/art/recent': summary,
    [`/api/v1/art/block/${blockHash}`]: summary,
    [`/api/v1/art/tx/${txid}`]: {
      txid,
      inscriptions: [{ id: `${txid}i0`, type: 'image/png', kind: 'image', size: 2_048 }],
      rune: { kind: 'etch', name: 'UNIVERSE•SAMPLE•RUNE', symbol: 'U', id: '887412:1' },
    },
  };
  // The picture of the sample rune in asset-fixtures.mjs, named by its etching.
  entries['/api/v1/art/etching/2c6e0f4b8d2a6c0e4f8b2d6a0c4e8f2b6d0a4c8e2f6b0d4a8c2e6f0b4d8a2c6e'] =
    { __entry: true, status: 200, contentType: 'image/png', response: solidPng(32, colours[1]) };
  images.forEach((image, i) => {
    entries[`/api/v1/art/content/${image.id}`] = { __entry: true, status: 200, contentType: 'image/png', response: solidPng(32, colours[i]) };
  });
  return entries;
}

// The dashboard aggregate carries the same buckets the bucket route serves,
// assigned after the table exists so there is one source for both spellings.
chainFixtures['/api/v1/dogecoin/dashboard'].buckets =
  chainFixtures['/api/v1/dogecoin/candidate-buckets'];
chainFixtures['/api/v1/zcash/dashboard'].buckets =
  chainFixtures['/api/v1/zcash/candidate-buckets'];

/** The tip the dashboard fixtures agree on, matching the capability tip. */
function fixtureTip(chain) {
  const observedAt = new Date(Date.now() - 15_000).toISOString();
  return {
    heightAtomic: chain === 'dogecoin' ? '5623041' : '3464729',
    blockHash: chain === 'dogecoin' ? DOGE_BLOCK : ZEC_BLOCK,
    observedAt,
  };
}

/** Twelve stored blocks below the tip, with proven and unproven facts mixed. */
function recentBlocksFixture(chain) {
  const tip = fixtureTip(chain);
  const tipHeight = Number(tip.heightAtomic);
  const target = chain === 'dogecoin' ? 60 : 75;
  const pools = chain === 'dogecoin'
    ? [
        { poolId: 'viabtc', name: 'ViaBTC', evidence: 'auxpow-parent-tag' },
        { poolId: 'f2pool', name: 'F2Pool', evidence: 'payout-address' },
        null,
      ]
    : [
        { poolId: 'viabtc', name: 'ViaBTC', evidence: 'payout-address' },
        { poolId: '2miners', name: '2Miners', evidence: 'coinbase-tag' },
        null,
      ];
  const blocks = [];
  for (let index = 0; index < 12; index += 1) {
    const height = tipHeight - index;
    const pool = pools[index % pools.length];
    blocks.push({
      heightAtomic: String(height),
      hash: `${height.toString(16)}`.padStart(64, chain === 'dogecoin' ? 'd' : '0'),
      time: new Date(Date.now() - 15_000 - index * target * 1000 - (index % 3) * 11_000).toISOString(),
      txCountAtomic: String(40 + ((index * 37) % 260)),
      sizeBytesAtomic: chain === 'zcash' && index % 5 === 4 ? null : String(21_000 + ((index * 53_017) % 640_000)),
      feesAtomic: index % 4 === 3 ? null : String(120_000_000 + ((index * 97_003_331) % 9_000_000_000)),
      subsidyAtomic: chain === 'dogecoin' ? '1000000000000' : '156250000',
      rewardAtomic: index % 4 === 3 ? null : String((chain === 'dogecoin' ? 1_000_000_000_000 : 156_250_000) + 120_000_000 + ((index * 97_003_331) % 9_000_000_000)),
      medianFeeRateDecimal: chain === 'dogecoin' ? String(1_000_000 + ((index * 811_001) % 12_000_000)) : null,
      difficultyDecimal: chain === 'dogecoin' ? '13648321.5' : '68227341.2',
      intervalSecondsAtomic: index === 11 ? null : String(target + ((index * 29) % 44) - 20),
      miner: pool
        ? { poolId: pool.poolId, name: pool.name, evidence: pool.evidence }
        : { poolId: null, name: null, evidence: null },
    });
  }
  return {
    schemaVersion: 'universe-recent-blocks-v1',
    chain,
    network: 'mainnet',
    tip,
    blocks,
    coverage: {
      fromHeightAtomic: String(tipHeight - 4_320),
      toHeightAtomic: tip.heightAtomic,
      complete: true,
    },
    observedAt: new Date(Date.now() - 12_000).toISOString(),
  };
}

function feesFixture(chain) {
  const tip = fixtureTip(chain);
  const observedAt = new Date(Date.now() - 12_000).toISOString();
  if (chain === 'dogecoin') {
    return {
      schemaVersion: 'universe-fee-recommendations-v1',
      chain,
      network: 'mainnet',
      kind: 'fee-per-kilobyte',
      unit: 'koinu/kB',
      levels: [
        { id: 'none', amountDecimal: '100000', basis: 'relay-floor' },
        { id: 'low', amountDecimal: '1160000', basis: 'node-estimate' },
        { id: 'medium', amountDecimal: '5200000', basis: 'node-estimate' },
        { id: 'high', amountDecimal: '11190476', basis: 'node-estimate' },
      ],
      minRelayFeeAtomicPerKb: '100000',
      tip,
      observedAt,
    };
  }
  return {
    schemaVersion: 'universe-fee-recommendations-v1',
    chain,
    network: 'mainnet',
    kind: 'zip-317',
    unit: 'zatoshi',
    marginalFeeAtomic: '5000',
    graceActionsAtomic: '2',
    typicalConventionalFeeAtomic: '10000',
    paidShareDecimal: '0.75',
    basis: 'zip317-conventional',
    tip,
    observedAt,
  };
}

function miningSummaryFixture(chain) {
  const tip = fixtureTip(chain);
  const observedAt = new Date(Date.now() - 12_000).toISOString();
  return chain === 'dogecoin'
    ? {
        schemaVersion: 'universe-mining-summary-v1',
        chain,
        network: 'mainnet',
        tip,
        difficultyDecimal: '13648321.5',
        networkRateDecimal: '976431000000000',
        hashrateUnit: 'hashes-per-second',
        algorithm: 'scrypt (AuxPoW merged mining)',
        targetBlockSecondsAtomic: '60',
        observedIntervalSecondsDecimal: '61.4',
        windowBlocksAtomic: '1008',
        subsidyAtomic: '1000000000000',
        meanRewardAtomic: '1002481202210',
        meanFeesAtomic: '2481202210',
        // Every Dogecoin coinbase is transparent, so the window and the two
        // denominators agree and the page states the window alone.
        rewardBlocksAtomic: '1008',
        feeBlocksAtomic: '1008',
        mergedMining: { supported: true, noticeId: 'dogecoin-auxpow' },
        observedAt,
      }
    : {
        schemaVersion: 'universe-mining-summary-v1',
        chain,
        network: 'mainnet',
        tip,
        difficultyDecimal: '68227341.2',
        networkRateDecimal: '8123400000',
        hashrateUnit: 'solutions-per-second',
        algorithm: 'Equihash',
        targetBlockSecondsAtomic: '75',
        observedIntervalSecondsDecimal: '74.2',
        windowBlocksAtomic: '960',
        subsidyAtomic: '156250000',
        meanRewardAtomic: '156329100',
        meanFeesAtomic: '79100',
        // The production reading: about three percent of a Zcash window pays
        // a shielded coinbase, so neither figure can be derived from it and
        // the means are over the rest. This is the state that makes the page
        // say which blocks it measured.
        rewardBlocksAtomic: '931',
        feeBlocksAtomic: '931',
        mergedMining: { supported: false, noticeId: null },
        observedAt,
      };
}

function miningPoolsFixture(chain) {
  const observedAt = new Date(Date.now() - 12_000).toISOString();
  const pools = chain === 'dogecoin'
    ? [
        { poolId: 'viabtc', name: 'ViaBTC', blocksAtomic: '4183', shareDecimal: '0.415', evidence: ['auxpow-parent-tag'] },
        { poolId: 'f2pool', name: 'F2Pool', blocksAtomic: '2140', shareDecimal: '0.212', evidence: ['payout-address', 'auxpow-parent-tag'] },
        { poolId: 'antpool', name: 'AntPool', blocksAtomic: '1612', shareDecimal: '0.160', evidence: ['auxpow-parent-tag'] },
        { poolId: 'litecoinpool', name: 'Litecoinpool.org', blocksAtomic: '905', shareDecimal: '0.090', evidence: ['auxpow-parent-tag'] },
        { poolId: 'unknown', name: 'Unknown', blocksAtomic: '1240', shareDecimal: '0.123', evidence: [] },
      ]
    : [
        { poolId: 'viabtc', name: 'ViaBTC', blocksAtomic: '3410', shareDecimal: '0.423', evidence: ['payout-address'] },
        { poolId: 'f2pool', name: 'F2Pool', blocksAtomic: '2120', shareDecimal: '0.263', evidence: ['payout-address'] },
        { poolId: '2miners', name: '2Miners', blocksAtomic: '1180', shareDecimal: '0.146', evidence: ['coinbase-tag'] },
        { poolId: 'unknown', name: 'Unknown', blocksAtomic: '1353', shareDecimal: '0.168', evidence: [] },
      ];
  return {
    schemaVersion: 'universe-mining-pools-v1',
    chain,
    network: 'mainnet',
    windowId: '1w',
    windowBlocksAtomic: pools.reduce((sum, pool) => sum + Number(pool.blocksAtomic), 0).toString(),
    pools,
    attributionDatasetVersion: 'universe-pools-v1',
    coverageComplete: true,
    observedAt,
  };
}

function dashboardFixture(chain) {
  return {
    schemaVersion: 'universe-chain-dashboard-v1',
    chain,
    network: 'mainnet',
    tip: fixtureTip(chain),
    recentBlocks: recentBlocksFixture(chain),
    // Buckets are assigned after the fixture table exists; see the bottom
    // of this file.
    buckets: null,
    fees: feesFixture(chain),
    mempool: {
      txCountAtomic: chain === 'dogecoin' ? '644' : '12',
      totalSizeBytesAtomic: chain === 'dogecoin' ? '1489338' : '23620',
      totalFeesAtomic: chain === 'dogecoin' ? null : '195500',
      arrivalRatePerSecondDecimal: chain === 'dogecoin' ? '2.140' : '0.080',
      observedAt: new Date(Date.now() - 12_000).toISOString(),
    },
    mining: miningSummaryFixture(chain),
    subsystems: [
      { id: 'core-node', state: 'ready', reasonIds: [] },
      { id: 'confirmed-history', state: 'ready', reasonIds: [] },
      { id: 'address-history', state: 'ready', reasonIds: [] },
      { id: 'mempool', state: 'ready', reasonIds: [] },
      { id: 'mining-analytics', state: 'ready', reasonIds: [] },
      { id: 'historical-statistics', state: 'ready', reasonIds: [] },
      { id: 'protocol-indexers', state: chain === 'dogecoin' ? 'degraded' : 'ready', reasonIds: chain === 'dogecoin' ? ['protocol-authority-stale'] : [] },
    ],
    observedAt: new Date(Date.now() - 12_000).toISOString(),
  };
}

/** One deterministic week of points per series, at one-hour resolution. */
function chartSeriesFixtures(chain) {
  // Listed here rather than at module scope: the fixture table calls this
  // while the module is still initializing, before top-level consts exist.
  const CHART_FIXTURE_SERIES = [
    'mempool-count', 'mempool-size', 'mempool-fees', 'block-fees',
    'block-rewards', 'block-fees-subsidy', 'block-fee-rates', 'block-sizes',
    'block-count', 'block-interval', 'difficulty', 'hashrate', 'pools-dominance',
  ];
  const entries = {};
  for (const seriesId of CHART_FIXTURE_SERIES) {
    entries[`/api/v1/${chain}/charts/${seriesId}`] = chartSeriesFixture(chain, seriesId);
  }
  return entries;
}

function chartSeriesFixture(chain, seriesId) {
  const nowUnix = Math.floor(Date.now() / 1000);
  const from = nowUnix - 7 * 86_400;
  const points = (seed, scale, base) => {
    const rows = [];
    for (let hour = 0; hour < 168; hour += 1) {
      const wobble = Math.abs(Math.sin(seed + hour / 9)) * scale;
      rows.push([String(from + hour * 3_600), (base + wobble).toFixed(3)]);
    }
    return rows;
  };
  const atomicUnit = chain === 'dogecoin' ? 'koinu' : 'zatoshi';
  const lines = {
    'mempool-count': [{ key: 'count', unit: 'transactions', points: points(1, 900, 120) }],
    'mempool-size': [{ key: 'size', unit: 'bytes', points: points(2, 2_400_000, 210_000) }],
    'mempool-fees': [{ key: 'fees', unit: atomicUnit, points: points(3, 9_000_000_000, 400_000_000) }],
    'block-fees': [{ key: 'fees', unit: atomicUnit, points: points(4, 8_000_000_000, 900_000_000) }],
    'block-rewards': [{ key: 'reward', unit: atomicUnit, points: points(5, 8_000_000_000, chain === 'dogecoin' ? 1_000_000_000_000 : 156_250_000) }],
    'block-fees-subsidy': [
      { key: 'fees', unit: atomicUnit, points: points(6, 8_000_000_000, 900_000_000) },
      { key: 'subsidy', unit: atomicUnit, points: points(0, 0, chain === 'dogecoin' ? 1_000_000_000_000 : 156_250_000) },
    ],
    'block-fee-rates': [{ key: 'median', unit: chain === 'dogecoin' ? 'koinu/kB' : 'zatoshi', points: points(7, 9_000_000, 1_000_000) }],
    'block-sizes': [{ key: 'size', unit: 'bytes', points: points(8, 500_000, 40_000) }],
    'block-count': [{ key: 'blocks', unit: 'blocks', points: points(9, 12, 54) }],
    'block-interval': [
      { key: 'observed', unit: 'seconds', points: points(10, 30, chain === 'dogecoin' ? 48 : 62) },
      { key: 'target', unit: 'seconds', points: points(0, 0, chain === 'dogecoin' ? 60 : 75) },
    ],
    difficulty: [{ key: 'difficulty', unit: 'difficulty', points: points(11, 2_000_000, chain === 'dogecoin' ? 12_600_000 : 66_000_000) }],
    hashrate: [{ key: 'rate', unit: chain === 'dogecoin' ? 'hashes-per-second' : 'solutions-per-second', points: points(12, 220_000_000_000_000, chain === 'dogecoin' ? 860_000_000_000_000 : 7_600_000_000) }],
    'pools-dominance': [
      { key: 'viabtc', unit: 'share', points: points(13, 0.08, 0.38) },
      { key: 'f2pool', unit: 'share', points: points(14, 0.06, 0.2) },
      { key: 'unknown', unit: 'share', points: points(15, 0.05, 0.12) },
    ],
  }[seriesId];
  return {
    schemaVersion: 'universe-chart-series-v1',
    chain,
    network: 'mainnet',
    seriesId,
    rangeId: '1w',
    lines,
    aggregation: seriesId.startsWith('mempool-') ? 'sample' : 'mean',
    bucketSecondsAtomic: '3600',
    coverage: {
      fromAtomic: String(from),
      toAtomic: String(nowUnix),
      complete: true,
      earliestAtomic: String(from - 21 * 86_400),
    },
    sourceHeightAtomic: fixtureTip(chain).heightAtomic,
    observedAt: new Date(Date.now() - 12_000).toISOString(),
  };
}

/**
 * Dogecoin as it stood on 2026-08-29: caught up on blocks, not ready overall,
 * because the protocol side is not answering and the DRC-20 index was created
 * without the flag that would let it serve at all.
 */
const DOGECOIN_NOT_READY = {
  ready: false,
  degradedReasons: [
    'base-chain-authority-unavailable',
    'confirmed-history-authority-unavailable',
    'protocol-history-unavailable',
  ],
};

/** Answering, and behind. Not a failure: every figure is true as of an older block. */
const DOGECOIN_BEHIND = {
  ready: false,
  degradedReasons: ['protocol-history-partial'],
};

export const chainStateOverrides = {
  // A pending set that is genuinely empty and says so.
  //
  // This is a real and common production state: at 2026-08-29T08:54Z the live
  // Zcash pending set held nothing and reported its view complete. It has to
  // read as a proven none rather than as a list that failed to arrive, and
  // without a fixture the page said neither.
  'chain-empty-pending': {
    '/api/v1/zcash/mempool': {
      body: {
        snapshot: {
          network: 'mainnet',
          snapshotId: 'zcash-ba6a8834d37e822b13a88c323255e2b3d2c6e68d',
          sequenceAtomic: '384',
          completeness: 'complete',
          transactionCountAtomic: '0',
          observedAt: new Date(Date.now() - 11_000).toISOString(),
        },
        transactions: [],
      },
    },
    '/api/v1/dogecoin/mempool': {
      body: {
        snapshot: {
          network: 'mainnet',
          snapshotId: 'dogecoin-partial-view',
          sequenceAtomic: '12',
          completeness: 'partial',
          observedAt: new Date(Date.now() - 11_000).toISOString(),
        },
        transactions: [],
      },
    },
    // The cubes beside an empty list must also be empty: a populated bucket
    // view above an empty pending list is a disagreement production cannot
    // produce, both come from the same snapshot.
    '/api/v1/dogecoin/candidate-buckets': {
      body: {
        schemaVersion: 'universe-candidate-buckets-v1',
        chain: 'dogecoin', network: 'mainnet',
        snapshotId: 'dogecoin-partial-view', sequenceAtomic: '12',
        observedAt: new Date(Date.now() - 11_000).toISOString(),
        tip: null, completeness: 'partial',
        semantics: 'ordered-by-fee-policy',
        feeModel: { kind: 'fee-per-kilobyte', unit: 'koinu/kB', minRelayFeeAtomicPerKb: '100000' },
        capacity: { maxBlockSizeBytesAtomic: '1000000', minerSoftCapBytesAtomic: null, targetBlockSecondsAtomic: '60' },
        buckets: [], disclosures: ['ordered-not-a-forecast'],
      },
    },
    '/api/v1/zcash/candidate-buckets': {
      body: {
        schemaVersion: 'universe-candidate-buckets-v1',
        chain: 'zcash', network: 'mainnet',
        snapshotId: 'zcash-ba6a8834d37e822b13a88c323255e2b3d2c6e68d', sequenceAtomic: '384',
        observedAt: new Date(Date.now() - 11_000).toISOString(),
        tip: null, completeness: 'complete',
        semantics: 'zip317-eligibility-tiers',
        feeModel: { kind: 'zip-317', unit: 'zatoshi/logical-action', revisionAtomic: '1', marginalFeeAtomic: '5000', graceActionsAtomic: '2', unpaidActionLimitAtomic: null },
        capacity: { maxBlockSizeBytesAtomic: '2000000', minerSoftCapBytesAtomic: null, targetBlockSecondsAtomic: '75' },
        buckets: [], disclosures: ['zip317-random-selection'],
      },
    },
  },

  // Both chain authorities are unreachable. The page must say the status is
  // unavailable and must not present an empty overview as a working one.
  'chain-authority-down': {
    // The list too. It is the same overlay, so an outage that reaches one
    // reaches both, and overriding only the single status photographed a
    // header claiming the chain is ready above a page saying it cannot be
    // reached, which production cannot produce.
    '/api/v1/chains': { status: 503 },
    '/api/v1/dogecoin/status': { status: 503 },
    '/api/v1/zcash/status': { status: 503 },
    '/api/v1/dogecoin/mempool': { status: 503 },
    '/api/v1/zcash/mempool': { status: 503 },
    '/api/v1/dogecoin/candidate-buckets': { status: 503 },
    '/api/v1/zcash/candidate-buckets': { status: 503 },
    // The dashboard families ride the same overlay, so the same outage
    // reaches every one of them. The dashboard page has to degrade panel by
    // panel under this, never blank the page.
    '/api/v1/dogecoin/dashboard': { status: 503 },
    '/api/v1/zcash/dashboard': { status: 503 },
    '/api/v1/dogecoin/blocks/recent': { status: 503 },
    '/api/v1/zcash/blocks/recent': { status: 503 },
    '/api/v1/dogecoin/fees': { status: 503 },
    '/api/v1/zcash/fees': { status: 503 },
    '/api/v1/dogecoin/mining': { status: 503 },
    '/api/v1/zcash/mining': { status: 503 },
    '/api/v1/dogecoin/charts/': { status: 503 },
    '/api/v1/zcash/charts/': { status: 503 },
  },

  // The authority answers, and says it is behind. This is the state the whole
  // status rail exists for, and it is not a failure: every figure on the page
  // is true as of a block that is not the tip, and the page has to say so.
  'chain-behind': {
    '/api/v1/chains': {
      body: [capability('dogecoin', DOGECOIN_BEHIND), capability('zcash')],
    },
    '/api/v1/dogecoin/status': {
      body: capability('dogecoin', {
        ...DOGECOIN_BEHIND,
        lagBlocksAtomic: '2841',
        sync: { state: 'degraded', initialBlockDownload: false, progressDecimal: '0.9994', updatedAt: new Date(Date.now() - 20_000).toISOString() },
        coverage: { confirmedHistory: 'partial', addressHistory: 'partial', protocolHistory: 'partial' },
      }),
    },
  },

  // A chain whose node is caught up while the protocol side is not, which is
  // what Dogecoin published on 2026-08-29: ready false, sync ready, three
  // reasons, and a DRC-20 index that was created without the flag and so
  // cannot serve it at all. Reading the sync state alone printed Ready in the
  // proven tone on a chain that had just said no, and the reasons were carried
  // in the same document and rendered nowhere.
  'chain-not-ready-protocols': {
    // The header switcher reads the chain list and the page reads the single
    // status, so a fixture that overrides one and not the other photographs a
    // disagreement production cannot produce, both documents come from the
    // same overlay.
    '/api/v1/chains': {
      body: [
        capability('dogecoin', DOGECOIN_NOT_READY),
        capability('zcash'),
      ],
    },
    '/api/v1/dogecoin/status': {
      body: capability('dogecoin', {
        ...DOGECOIN_NOT_READY,
        protocols: [
          { protocolId: 'doginals', state: 'degraded', coverage: 'unavailable', updatedAt: null, lagBlocksAtomic: null, degradedReasons: ['protocol-authority-unavailable'] },
          { protocolId: 'drc20', state: 'unavailable', coverage: 'unavailable', updatedAt: null, lagBlocksAtomic: null, degradedReasons: ['authority-capability-disabled'] },
          // Ready, and still reporting two edges of its coverage. Those are
          // not faults and must not be printed as though they were.
          { protocolId: 'tap_doge', state: 'ready', coverage: 'complete', updatedAt: new Date(Date.now() - 20_000).toISOString(), lagBlocksAtomic: '0', degradedReasons: ['pending-protocol-coverage-unavailable', 'reorg-evidence-tail-only'] },
        ],
      }),
    },
  },

  // A chain that withholds readiness and states no reason for it. The page has
  // to say that out loud rather than leave the space where the explanation
  // belongs empty, which reads as a chain that is simply fine.
  'chain-not-ready-unexplained': {
    '/api/v1/chains': {
      body: [
        capability('dogecoin'),
        capability('zcash', { ready: false, degradedReasons: [] }),
      ],
    },
    '/api/v1/zcash/status': {
      body: capability('zcash', { ready: false, degradedReasons: [] }),
    },
  },

  // The object simply is not there. A 404 from the authority is an answer, not
  // an outage, and the page must not describe it as one.
  'chain-object-missing': {
    [`/api/v1/dogecoin/tx/${DOGE_TXID}`]: { status: 404 },
    [`/api/v1/dogecoin/block/${DOGE_BLOCK}`]: { status: 404 },
    [`/api/v1/dogecoin/address/${DOGE_ADDRESS}`]: { status: 404 },
  },
};

/**
 * The chain failure states describe the chain-domain API, so running them
 * against a Bitcoin route measures nothing and costs a page load in every
 * theme and at every width. Each one names the route prefixes it applies to,
 * and the matrix skips the rest.
 *
 * Only the states declared here are scoped. Every state without an entry
 * still runs against every route, which is what the Bitcoin states have
 * always done.
 */
export const chainStateScope = {
  'chain-empty-pending': ['dogecoin-mempool', 'zcash-mempool'],
  'chain-authority-down': ['dogecoin', 'zcash'],
  'chain-behind': ['dogecoin'],
  'chain-not-ready-protocols': ['dogecoin'],
  'chain-not-ready-unexplained': ['zcash'],
  'chain-object-missing': ['dogecoin'],
};

export const chainSampleIds = { DOGE_TXID, DOGE_BLOCK, DOGE_ADDRESS, DOGE_DUNE_ID, ZEC_TXID, ZEC_BLOCK, ZEC_ADDRESS, ZEC_ZRC20 };

/** A solid-colour RGB PNG, built here so the fixture carries no binary file. */
function solidPng(size, rgb) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) {c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;}
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) {c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);}
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolour RGB
  const row = Buffer.from([0, ...Array.from({ length: size }, () => rgb).flat()]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
