/**
 * Pages the review never opened, with an answer for everything they read.
 *
 * All of it is sample data and says so in its names, except the first Bitcoin
 * payment and one recorded next block, which are public chain facts. It only
 * ever answers inside the review browser.
 */
import { fixtures } from './fixtures.mjs';

const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64);
const OWNER = 'bc1p' + 'q'.repeat(58);
const PAYMENT = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';
/** The payment the other samples already use. */
const WAITING = '9f4a1c7e5b2d8036a1f4c9e7b3d5081a2c6e4f9b7d3a1c58e26f0b4d9a7c3e15';
const DBTC = '0x7304a271349E3bC007C1D8841B5E6584d866DcCB', DBTC_ID = 'eip155:56:' + DBTC.toLowerCase();
const RECEIPT = '0x' + 'cd'.repeat(32), HOLDER = '0x' + 'ab'.repeat(20);

/**
 * Static or typed-in tools need no answers, and Fractal asks nothing while the
 * site has no Fractal source. The rest read the samples below.
 */
export const pageRoutes = [
  { id: 'send', path: '/tx/push', name: 'Send a signed payment' },
  { id: 'send-test', path: '/tx/test', name: 'Test a payment' },
  { id: 'stale-blocks', path: '/blocks/stale', name: 'Orphaned blocks' },
  { id: 'payment-map', path: `/graph/tx/${PAYMENT}`, name: 'Where a payment came from' },
  { id: 'next-block', path: '/network/templates', name: 'Next block' },
  { id: 'coin-supply', path: '/utxo-set', name: 'Coin supply' },
  { id: 'ark', path: '/ark', name: 'Ark start' },
  { id: 'bridges', path: '/l2', name: 'Bridges' },
  { id: 'bridge', path: '/l2/one', name: 'One bridge' },
  { id: 'taproot-assets', path: '/taproot-assets', name: 'Taproot Assets' },
  { id: 'taproot-asset', path: `/taproot-assets/asset/${'1'.repeat(64)}`, name: 'One Taproot asset' },
  { id: 'lightning-offers', path: '/lightning/offers', name: 'Lightning offers' },
  { id: 'lightning-quotes', path: '/lightning/rfq', name: 'Lightning quotes' },
  { id: 'fractal', path: '/fractal', name: 'Fractal' },
  { id: 'fractal-tokens', path: '/fractal/cat20', name: 'Fractal tokens' },
  { id: 'fractal-token', path: `/fractal/cat20/token/${'1'.repeat(64)}_0`, name: 'One Fractal token' },
  { id: 'wildkin', path: '/wildkin', name: 'Wildkin' },
  { id: 'wildkin-creatures', path: '/wildkin/creatures', name: 'Wildkin creatures' },
  { id: 'wildkin-creature', path: '/wildkin/creature/WK-SAMPLE-2', name: 'One Wildkin creature' },
  { id: 'wildkin-families', path: '/wildkin/bloodlines', name: 'Wildkin families' },
  { id: 'absp', path: '/protocols/absp', name: 'ABSP tokens' },
  { id: 'absp-dbtc', path: `/protocols/absp/${DBTC}`, name: 'DBTC' },
  { id: 'absp-receipt', path: `/protocols/absp/tx/${RECEIPT}`, name: 'ABSP receipt' },
  { id: 'collections', path: '/collections', name: 'Collections' },
  { id: 'collection', path: '/collection/sample-1', name: 'One collection' },
  { id: 'tokens', path: '/tokens', name: 'Tokens' },
  { id: 'tool-psbt', path: '/tools/psbt', name: 'Unsigned payment reader' },
  { id: 'tool-package', path: '/tools/package', name: 'Payment package check' },
  { id: 'tool-script', path: '/tools/script', name: 'Script tool' },
  { id: 'tool-miniscript', path: '/tools/miniscript', name: 'Miniscript tool' },
  { id: 'tool-descriptor', path: '/tools/descriptor', name: 'Descriptor tool' },
  { id: 'tool-taproot', path: '/tools/taproot', name: 'Taproot tool' },
  { id: 'tool-calculator', path: '/tools/calculator', name: 'Calculator' },
  { id: 'tool-payment', path: '/tools/payment', name: 'Payment request' },
  { id: 'tool-payment-name', path: '/tools/payment/bip353', name: 'Pay a name' },
  { id: 'tool-payment-link', path: '/tools/payment/bip21', name: 'Payment link' },
  { id: 'utreexo', path: '/utreexo', name: 'Coin set proof' },
  { id: 'fee-boost', path: `/tx/${WAITING}/bump`, name: 'Speed up a payment' },
  { id: 'our-node', path: '/node', name: 'Our node' },
  { id: 'our-node-ask', path: '/node/rpc', name: 'Ask our node' },
  { id: 'node-view', path: '/network/nodes', name: 'What our node sees' },
  { id: 'node-rules', path: '/network/policy', name: 'What our node accepts' },
  { id: 'node-spread', path: '/network/propagation', name: 'When our node saw a payment' },
  { id: 'live', path: '/live', name: 'Live view' },
  { id: 'rgb', path: '/rgb', name: 'RGB' },
  { id: 'rgb-check', path: '/rgb/validate', name: 'RGB check' },
  { id: 'zcash-key', path: '/zcash/privacy/workspace', name: 'Zcash viewing key' },
  { id: 'liquid-unblind', path: '/liquid/unblind', name: 'Liquid amounts' },
  { id: 'privacy-lab', path: '/labs/privacy', name: 'Privacy check' },
  { id: 'privacy-lab-payment', path: `/labs/privacy/${PAYMENT}`, name: 'Privacy of one payment' },
  { id: 'mining-lab', path: '/labs/mining', name: 'Mining lab' },
  { id: 'mining-lab-bitcoin', path: '/labs/mining/bitcoin', name: 'Mining lab, Bitcoin' },
  { id: 'mining-lab-dogecoin', path: '/labs/mining/dogecoin', name: 'Mining lab, Dogecoin' },
  { id: 'mining-lab-reorgs', path: '/labs/mining/reorgs', name: 'Mining lab, replaced blocks' },
  { id: 'share', path: '/share', name: 'Shared into the app' },
  { id: 'privacy-policy', path: '/privacy-policy', name: 'Privacy' },
  { id: 'terms', path: '/terms-of-service', name: 'Terms' },
  { id: 'offline', path: '/offline', name: 'Offline' },
  { id: 'agents', path: '/agents', name: 'Agents' },
  { id: 'system-status', path: '/system-status', name: 'System status' },
];

const asset = (i, more = {}) => ({
  assetId: String(i).repeat(64), assetType: 'normal', name: `Sample dollar ${i}`, genesisPoint: `${B}:0`, genesisHeight: 870000,
  totalAmountAtomic: '2100000000', anchorTxid: B, anchorOutpoint: `${B}:0`, scriptKey: `02${A}`, hasProofFile: true, mintTime: 1, ...more,
});
const bridge = (id, more = {}) => ({
  id, name: `Sample bridge ${id}`, architecture: 'bitvm2', trustModel: '1-of-n', bridgeContractAddress: OWNER, lockedBtcSats: '123456789012',
  operatorCount: 5, challengePeriodBlocks: 1008, activeChallengesCount: 1, status: 'live', description: 'A sample.', ...more,
});

const creature = (i, more = {}) => ({
  creatureId: `WK-SAMPLE-${i}`, inscriptionId: `${A}i0`, inscriptionNumber: 123456 + i, name: `Sample ${i}`, generation: i > 1 ? 1 : 0,
  bindingUtxo: `${A}:0`, ownerAddress: OWNER, ...(i > 1 ? { parentAId: 'WK-SAMPLE-0', parentBId: 'WK-SAMPLE-1' } : {}), genomeHex: 'ab'.repeat(24),
  formatTag: 'wk', rulesetVersion: 1, hasBraided: i < 2, status: i < 2 ? 'braided' : 'active', birthBlockHeight: 900000, birthTimestamp: 1, ...more,
});

const evidence = { state: 'live', verifiedAt: '2026-12-23T00:00:00.000Z', checkpoint: { heightAtomic: '140000000' } };
const dbtc = {
  id: DBTC_ID, chain: 'eip155:56', address: DBTC, name: 'Hyper-Deflationary Bitcoin', symbol: 'DBTC', decimals: 18, category: 'official', lifecycle: 'deployed',
  creation: { transactionHash: '0xeba0cfcf5914756b5162f765ecd6a374058873f3d34145f1daf6b1628ca6b8d1', blockHeightAtomic: '136045285' },
  supply: { genesisAtomic: '21000000000000000000000', currentAtomic: '20000000000000000000000', burnedAtomic: '1000000000000000000000', callableMint: false },
  holders: 2, market: null, links: { core: 'https://bitcoinuniverse.io/absp/dbtc' },
};
const step = (kind, logIndex, amountAtomic) => ({ kind, logIndex, amountAtomic, transactionHash: RECEIPT, blockHeightAtomic: '139887955', from: HOLDER, to: HOLDER });

const blockHash = 'ab'.repeat(32);
const ready = (data) => ({ state: 'ready', data, reason: null });
const arrival = (name, deltaFromFirstMs) => ({ nodeId: name, nodeName: name, arrivedAt: 1, deltaFromFirstMs, accepted: true, presence: 'present', completePoll: true, previousCompletePollUtc: null });

export const pageFixtures = {
  '/api/v1/taproot-assets/assets': { assets: [asset(1), asset(2, { assetType: 'collectible', name: 'A very long sample collectible name that has to wrap', totalAmountAtomic: '1' })], total: 2 },
  [`/api/v1/taproot-assets/assets/${'1'.repeat(64)}`]: asset(1),
  '/api/v1/taproot-assets/groups': { groups: [{ groupKey: `02${A}`, name: 'Sample dollars', totalAssetsCount: 3, totalCirculatingSupplyAtomic: '9' }], total: 1 },

  '/api/v1/l2/systems': { systems: [
    bridge('one'),
    bridge('two', { name: 'A sample bridge with quite a long name to wrap', trustModel: 'multisig-federated', lockedBtcSats: '2345678901', operatorCount: 15, status: 'halted', challengePeriodBlocks: 6 }),
  ] },
  '/api/v1/l2/systems/one': bridge('one'),
  '/api/v1/l2/challenges': { challenges: [{ challengeId: 'c1', systemId: 'one', assertionTxid: A, challengeTxid: A, assertBlockHeight: 1, challengerAddress: 'x', bondAmountSats: '1', status: 'pending_response', timeoutBlockHeight: 981999 }] },

  '/api/v1/wildkin/status': { ruleset: 'sample', activationStatus: 'draft', totalCreaturesCount: 3, totalBraidsCount: 1, maxAncestryDepth: 2, latestCreatures: [creature(2), creature(1)] },
  '/api/v1/wildkin/creatures': { creatures: [creature(0), creature(1), creature(2, { name: 'A sample creature with a very long name' })] },
  '/api/v1/wildkin/creatures/WK-SAMPLE-2': creature(2),
  '/api/v1/wildkin/braids': { braids: [true, false].map((valid) => ({
    braidTxid: A, heirCreatureId: 'WK-SAMPLE-2', parentAId: 'WK-SAMPLE-0', parentBId: 'WK-SAMPLE-1', inheritanceManifestHash: A, relationshipAttestationHash: A, blockHeight: 900000, timestamp: 1, confirmations: 9, valid,
  })) },

  '/api/v1/universe/absp/tokens': { evidence, tokens: [dbtc], total: 1, nextCursor: null },
  [`/api/v1/universe/absp/tokens/${DBTC}`]: { evidence, token: dbtc },
  [`/api/v1/universe/absp/tokens/${DBTC_ID.slice(10)}`]: { evidence, token: dbtc },
  [`/api/v1/universe/absp/tokens/${DBTC}/holders`]: { evidence, token: DBTC_ID, holders: [{ address: HOLDER, balanceAtomic: '15000000000000000000000' }, { address: '0x' + 'ef'.repeat(20), balanceAtomic: '5000000000000000000000' }], total: 2, nextCursor: null },
  [`/api/v1/universe/absp/tokens/${DBTC}/activity`]: { evidence, token: DBTC_ID, events: [step('token_transfer', 1, '2500000000000000000')], nextCursor: null },
  [`/api/v1/universe/absp/transactions/${RECEIPT}`]: { transactionHash: RECEIPT, status: 'indexed', finality: 'finalized', evidence, token: DBTC_ID, blockHeightAtomic: '139887955', nextCursor: null, events: [step('token_transfer', 1, '2500000000000000000'), step('pair_swap', 2, null)] },

  '/api/v1/utxo-set/checkpoints': { network: 'mainnet', total: 1, checkpoints: [{ network: 'mainnet', blockHeight: 981600, blockHash, muhashHex: 'cd'.repeat(32), totalTxOuts: 180000000, bogoSize: '13000000000', totalAmountSats: '2012999999999999', verifiedAtTimestamp: 1791158400 }] },
  '/api/v1/utxo-set/distribution': {
    network: 'mainnet', blockHeight: 981600, blockHash,
    valueCohorts: [{ label: '<10k sats', txOutCount: 160, totalAmountSats: '25', supplyPercentage: '2.5' }, { label: '>=1B sats', txOutCount: 40, totalAmountSats: '975', supplyPercentage: '97.5' }],
    scriptTypes: [{ scriptType: 'p2wpkh', count: 120, totalAmountSats: '600', percentage: '60' }, { scriptType: 'p2tr', count: 60, totalAmountSats: '100', percentage: '10' }, { scriptType: 'p2pkh', count: 20, totalAmountSats: '300', percentage: '30' }],
  },
  '/api/v1/utxo-set/protocols': { ordinalsBearingCount: 41000000, runesBearingCount: 12000000, stampsBearingCount: 300000, multiProtocolCount: 0, pureBitcoinCount: 126700000 },

  '/api/blocks': fixtures['/api/v1/blocks'],
  '/api/v1/utreexo/roots': { blockHeight: 981600, numLeaves: 180000000, forestRows: 28, roots: [blockHash, 'cd'.repeat(32), 'ef'.repeat(32)] },

  // For the first choice the page makes itself: the next block, at 14 sat/vB.
  [`/api/v1/mempool/bump/${WAITING}`]: {
    txid: WAITING, currentFeeSats: 1000, currentFeerate: 5, targetFeerate: 14, alreadyAtTarget: false, outputsToCheckForAssets: [0],
    rbf: { available: true, unavailableReason: null, requiredFeeSats: 2800, additionalFeeSats: 1800, resultingFeerate: 14, evictedTxids: [], evictedFeeSats: 1000, boundByReplacementRules: false, largestOutputSats: 100000, outputAfterBumpSats: 98200, outputWouldBecomeDust: false },
    cpfp: { available: true, unavailableReason: null, spendOutputIndex: 0, spendValueSats: 100000, childVsize: 110, requiredChildFeeSats: 3340, changeSats: 96660, changeIsDust: false, resultingPackageFeerate: 14 },
  },
  '/api/v1/node/overview': {
    observedAt: '2026-12-26T01:00:00Z',
    chain: ready({ chain: 'main', blocks: 981600, headers: 981600, initialBlockDownload: false, verificationProgress: 1, pruned: false, sizeOnDiskBytes: 760000000000, difficulty: 1.4e14, blocksBehindHeaders: 0 }),
    indexes: ready([{ name: 'txindex', synced: true, bestBlockHeight: 981600 }]),
    mempool: ready({ transactionCount: 91302, virtualSize: 48000000, usageBytes: 240000000, maxMempoolBytes: 300000000, minRelayFeeSatPerVb: 0.1, incrementalRelayFeeSatPerVb: 0.1, mempoolMinFeeSatPerVb: 0.1, fullReplacementEnabled: true, fullReplacementReported: true }),
    network: ready({ version: 290000, subversion: '/Satoshi:29.0.0/', protocolVersion: 70016, connections: 84, connectionsIn: 74, connectionsOut: 10, reachable: ['ipv4', 'onion'], relayFeeSatPerVb: 0.1 }),
    peers: ready({ total: 84, byNetwork: [{ network: 'ipv4', inbound: 60, outbound: 8, relaying: 66 }, { network: 'onion', inbound: 14, outbound: 2, relaying: 16 }], versions: [{ subversion: '/Satoshi:29.0.0/', count: 40 }, { subversion: '/Satoshi:28.1.0/', count: 44 }], oldestConnectionSeconds: 864000 }),
  },
  '/api/v1/node/rpc/catalog': { note: 'Sample', methods: [
    { name: 'getblockcount', category: 'chain', summary: 'The newest block number.', params: [], immutable: false, redacted: false, redactionNote: null },
    { name: 'getblockhash', category: 'chain', summary: 'The ID of one block.', params: [{ name: 'height', type: 'integer', required: true, description: 'Block number' }], immutable: true, redacted: false, redactionNote: null },
  ] },

  // Connected, with nothing to list yet.
  '/api/v1/ark/operators': { operators: [], total: 0 },
  '/api/v1/ark/batches': { batches: [], total: null, page: { after: '0', before: '1798250000', limit: 10, nativeObservedCount: 0, observedCount: 0, completeCatalogue: false, scope: 'bounded-native-completed-rounds', continuation: null } },
  '/api/v1/lightning/offers': { offers: [], total: 0, nextCursor: null, source: {
    implementation: 'CoreLightning', version: 'v25.12.0', nodeId: `02${A}`, network: 'mainnet', genesisHash: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
    publicationSha256: A, observedAt: '2026-12-26T01:00:00Z', scope: 'Sample', checkpoint: { height: 981600, hash: blockHash }, catalogAnchor: { height: 981600, hash: blockHash },
  } },

  '/api/v1/lightning/rfq': { quotes: [], total: 0 },

  '/api/v1/network/nodes': { total: 1, nodes: [{
    id: 'n1', name: 'Sample node', region: 'unknown', clientVersion: '/Satoshi:29.0.0/', protocolVersion: 70016, fullRbf: true, minRelayFeeRate: 0.1, clockOffsetMs: null, connectedPeers: 84,
    mempoolTxCount: 91302, status: 'online', network: 'mainnet', observedAtUtc: '2026-12-26T00:00:00Z', policySourceAvailable: true, scope: 'Sample',
  }] },
  '/api/v1/network/propagation': {
    txid: A, network: 'mainnet', state: 'observed', firstSeenTimestamp: 1798250825799, lastSeenTimestamp: 1798250825799,
    nodeObservations: [arrival('Sample node', 0), arrival('A second sample node with a long name', 1240)], medianLatencyMs: null, p95LatencyMs: null, spreadDeltaMs: null,
    observer: { observerId: 'sample', observers: 1, clockOffsetMs: null, clockUncertaintyMs: null, method: 'poll' }, window: {}, expiresAtUtc: null, scope: 'Sample',
  },

  /** A next block as the live site gave it on 26 December 2026. */
  '/api/v1/network/templates': {
    "network": "mainnet",
    "state": "observed",
    "blockHeight": 981630,
    "generatedAt": 1798251547142,
    "candidateTemplates": [
      {
        "poolName": "Universe next-block projection",
        "templateId": "tmpl-projection-981630-1798251547142",
        "sourceId": "src-mempool-projection",
        "sourceType": "mempool_projection",
        "observedAtUtc": "2026-12-26T02:19:07.142Z",
        "prevBlockHash": "0000000000000000000059af597fa01a035152d5b2a2fb5baddab6d7377ffb15",
        "txCount": 2615,
        "totalWeight": null,
        "estimatedWeight": 3991717,
        "weightBasis": "vsize-derived-estimate",
        "configuredNetwork": "mainnet",
        "observationContext": {
          "schema": "universe-template-observation-context-v1",
          "chain": "bitcoin",
          "network": "mainnet",
          "genesis_hash": "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
          "block_one_hash": "00000000839a8e6886ab5951d76f411475428afc90947ee320161bbf18eb6048",
          "signet_challenge": null,
          "checkpoint": {
            "height": 981629,
            "block_hash": "0000000000000000000059af597fa01a035152d5b2a2fb5baddab6d7377ffb15"
          },
          "observed_at_utc": "2026-12-26T02:19:07.139Z",
          "provenance": "backend-mempool-projection",
          "input_core_template_id": null
        },
        "totalFeesSats": "1598694",
        "expectedMedianFeeRate": null,
        "uniqueTxids": [
          "53f667ad90516086aaf45835089138148f3c059c660c30760d0d1a8bada33df1",
          "99495b60a9032d13aa5eff8169abdafcbb9c048cbb981c1f84d56b8c0f081a76",
          "c1c9660fd973ced78d7594cb2f36278aa3dc8dd97d0d38b4f72e243e213371b3"
        ],
        "missingFromLocalMempool": 4
      }
    ],
    "consensusMempoolTxCount": 92500,
    "missingFromLocalCount": 4,
    "feeRateSpreadSatVb": null,
    "sources": [
      {
        "sourceId": "src-core-gbt",
        "name": "Bitcoin Core getblocktemplate",
        "status": "offline",
        "lastTemplateAt": null,
        "lastError": "Core template observation unavailable"
      },
      {
        "sourceId": "src-mempool-projection",
        "name": "Universe next-block projection",
        "status": "active",
        "lastTemplateAt": "2026-12-26T02:19:07.142Z",
        "lastError": null
      }
    ],
    "observer": {
      "observerId": "owned-template-collector-mainnet",
      "observers": 1,
      "clockOffsetMs": null,
      "clockUncertaintyMs": null,
      "method": "owned Core getblocktemplate on a cold schedule and this backend's next-block projection"
    },
    "retention": {
      "templates": 200,
      "txidsPerTemplate": 5000
    },
    "scope": "Templates from the owned Core node and this backend's projection only; no pool template is observed. Fee-rate spread across pools is not measured."
  },

  /** The first Bitcoin payment between two people, block 170. */
  [`/api/tx/${PAYMENT}`]: {
    "txid": "f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16",
    "version": 1,
    "locktime": 0,
    "size": 275,
    "weight": 1100,
    "fee": 0,
    "vin": [
      {
        "is_coinbase": false,
        "prevout": {
          "value": 5000000000,
          "scriptpubkey": "410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac",
          "scriptpubkey_address": "",
          "scriptpubkey_asm": "OP_PUSHBYTES_65 0411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3 OP_CHECKSIG",
          "scriptpubkey_type": "p2pk"
        },
        "scriptsig": "47304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901",
        "scriptsig_asm": "OP_PUSHBYTES_71 304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901",
        "sequence": 4294967295,
        "txid": "0437cd7f8525ceed2324359c2d0ba26006d92d856a9c20fa0241106ee5a597c9",
        "vout": 0,
        "witness": [],
        "inner_redeemscript_asm": "",
        "inner_witnessscript_asm": ""
      }
    ],
    "vout": [
      {
        "value": 1000000000,
        "scriptpubkey": "4104ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84cac",
        "scriptpubkey_address": "",
        "scriptpubkey_asm": "OP_PUSHBYTES_65 04ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84c OP_CHECKSIG",
        "scriptpubkey_type": "p2pk"
      },
      {
        "value": 4000000000,
        "scriptpubkey": "410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac",
        "scriptpubkey_address": "",
        "scriptpubkey_asm": "OP_PUSHBYTES_65 0411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3 OP_CHECKSIG",
        "scriptpubkey_type": "p2pk"
      }
    ],
    "status": {
      "confirmed": true,
      "block_height": 170,
      "block_hash": "00000000d1145790a8694403d4063f323d499e655c83426834d4ce2f8dd4a2ee",
      "block_time": 1231731025
    },
    "order": 379461251,
    "vsize": 275,
    "adjustedVsize": 275,
    "sigops": 8,
    "feePerVsize": 0,
    "adjustedFeePerVsize": 0,
    "effectiveFeePerVsize": 0
  },
  [`/api/tx/${PAYMENT}/outspends`]: [
    {
      "spent": true,
      "txid": "ea44e97271691990157559d0bdd9959e02790c34db6c006d779e82fa5aee708e",
      "vin": 0,
      "status": {
        "confirmed": true,
        "block_height": 92240,
        "block_hash": "0000000000077430a94a5376bf2af42d4b1aebdecedfa9e4f7e3f0465a84d891",
        "block_time": 1289939967
      }
    },
    {
      "spent": true,
      "txid": "a16f3ce4dd5deb92d98ef5cf8afeaf0775ebca408f708b2146c4fb42b41e14be",
      "vin": 0,
      "status": {
        "confirmed": true,
        "block_height": 181,
        "block_hash": "00000000dc55860c8a29c58d45209318fa9e9dc2c1833a7226d86bc465afc6e5",
        "block_time": 1231740133
      }
    }
  ],
  // The example button on "What's inside a payment?" shows this picture. A plain square stands in for it here.
  '/api/v1/art/content/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799i0': { __entry: true, status: 200, contentType: 'image/svg+xml', response: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="#888" d="M0 0h8v8H0z"/></svg>' },
  [`/api/v1/tx/${PAYMENT}/rbf`]: { replacements: null, replaces: [] },
  '/api/v1/fullrbf/replacements': [{"tx": {"txid": "456d06130192cbcd24dbbe092f69677a2954daed37e4e6824324ee05c46da5ff", "fee": 181, "vsize": 152.25, "value": 138134, "rate": 1.1888341543513958, "time": 1798283744, "rbf": false, "fullRbf": true}, "time": 1798283744, "fullRbf": true, "replaces": [{"tx": {"txid": "c90bc1b0e96615bfe09e96eee10b0dab99c83d090bd53ed4735c05233967701a", "fee": 148, "vsize": 152.25, "value": 138167, "rate": 0.9720853858784894, "time": 1798283086, "rbf": false, "fullRbf": true}, "time": 1798283086, "fullRbf": true, "replaces": [{"tx": {"txid": "22f2f9ae053cfc102d33d4d60332f71f48f6c5de5320a5d334b44b68d9426cca", "fee": 115, "vsize": 152.25, "value": 138200, "rate": 0.7553366174055829, "time": 1798282522, "rbf": false, "fullRbf": true}, "time": 1798282522, "fullRbf": true, "replaces": [{"tx": {"txid": "e4d2c62db7d10dbdf04c57f978e797c2ad41bc6d24041514045704c3a73c1958", "fee": 82, "vsize": 152.25, "value": 138233, "rate": 0.5385878489326765, "time": 1798280452, "rbf": false, "fullRbf": true}, "time": 1798280452, "fullRbf": true, "replaces": [{"tx": {"txid": "4cecc58ca0a280185872c738d958a4e9e54a4abacdfde39dd7144a69353a9112", "fee": 49, "vsize": 152.25, "value": 138266, "rate": 0.3218390804597701, "time": 1798280393, "rbf": false, "fullRbf": true}, "time": 1798280393, "fullRbf": true, "replaces": [{"tx": {"txid": "332e6ed6cce179b7eadc191c668467a63e1a8f83bbaf66f8836fc11a8d24d00a", "fee": 16, "vsize": 152.25, "value": 138299, "rate": 0.10509031198686371, "time": 1798280280, "rbf": false}, "time": 1798280280, "interval": 113, "fullRbf": true, "replaces": []}], "interval": 59}], "interval": 2070}], "interval": 564}], "interval": 658}]}],
  [`/api/v1/mempool/packages/${PAYMENT}`]: { freshness: { withinBudget: true }, cluster: { txids: [PAYMENT] } },
};

/** A plain picture in one colour, so a sample never borrows somebody's art. */
const picture = (hue) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="hsl(${hue} 60% 45%)" d="M0 0h8v8H0z"/><circle cx="4" cy="4" r="2" fill="hsl(${hue} 70% 75%)"/></svg>`;
const art = (i) => `/ordinals/content/${'ab'.repeat(31)}${10 + i}i0`;
const collections = Array.from({ length: 30 }, (_, i) => ({ slug: `sample-${i}`, name: i === 2 ? 'A sample collection with a very long name' : `Sample collection ${i}`, totalItems: 10000 - i, verified: i < 5, imageUrl: art(i) }));

/** What the collection and token pages read from the marketplace, by path. */
const market = {
  '/hub/collection-cache/catalog/ordinals': { data: { collections } },
  '/hub/satflow/collection-stats/floors': { data: collections.map(({ slug }, i) => ({ slug, floor: i === 3 ? null : 4000000 - i * 90000, listedCount: 40 + i, sevenDayChange: i % 2 ? -4.2 : 12.5, thirtyDayChange: 1 })) },
  '/hub/collection-cache/collections/sample-1': { data: { slug: 'sample-1', name: 'Sample collection 1', image_url: art(1), total_items: 9999, verified: true, description: 'Made up for the page check.', creator: 'Nobody', inscription_min: 1000, inscription_max: 11000 } },
  '/hub/collection-cache/collections/sample-1/market-items': { items: Array.from({ length: 12 }, (_, i) => ({ inscriptionId: `${'ab'.repeat(31)}${10 + i}i0`, name: `Sample #${i}`, inscriptionNumber: 1000 + i, price: i < 8 ? 3000000 + i * 1000 : null, universe: { contentType: 'image/svg+xml' } })) },
  '/hub/runes/market': { data: Array.from({ length: 12 }, (_, i) => ({ runeId: `84000${i}:1`, name: i === 1 ? 'A•VERY•LONG•SAMPLE•RUNE•NAME' : `SAMPLE•RUNE•${i}`, symbol: '◆', floorSats: i ? 12.5 * i : 0.004, volumeSats: 90000000 - i, holders: 12000 - i, trades: 300 - i, changePercent: i % 2 ? -3.1 : 8.4 })) },
  '/hub/market/prices': { btcUsd: 84000 },
};
const marketPages = ['/collections', '/collection/sample-1', '/tokens'];

/** An answer for the three market pages only. Every other page keeps what it had. */
export function marketSample(page, pathname) {
  if (!marketPages.includes(page)) { return null; }
  if (/^\/hub\/ordinals\/content\//.test(pathname)) { return { contentType: 'image/svg+xml', body: picture(Number(pathname.slice(-4, -2)) * 37 % 360) }; }
  return market[pathname] ? { json: market[pathname] } : { status: 404, json: {} };
}
