// Deterministic API fixtures for the Universe Explorer visual and
// accessibility matrix.
//
// The production API is not a usable source of truth for a design review: it
// changes every block, and it cannot be asked to produce an empty address, a
// stalled authority, or a 40-deep replacement chain on demand. These fixtures
// pin every state the matrix has to prove, so a screenshot difference means the
// interface changed rather than the chain moved.
//
// Values are shaped like the real payloads and are internally consistent
// (fees match weights, counts match arrays). They are not real user data.

const TXID_A = '9f4a1c7e5b2d8036a1f4c9e7b3d5081a2c6e4f9b7d3a1c58e26f0b4d9a7c3e15';
const TXID_B = '3b7e9d1a5c8f2064e9b3d7a1c5f8026b4d9e7a3c1f5b8d260e4a9c7f3b1d5e82';
const TXID_C = 'c1e5a9d3f7b2408e6a1c5d9f3b7e0246a8c2e6f0b4d8a26ce0f4b8d2a6c0e4f8';
const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const BLOCK_HASH = '00000000000000000002a7c4c1e8b7d3f9a5c2e6b0d4f8a1c5e9b3d7f1a5c9e3';

export const fixtures = {
  '/api/v1/fees/recommended': {
    fastestFee: 14,
    halfHourFee: 11,
    hourFee: 8,
    economyFee: 4,
    minimumFee: 1,
  },

  '/api/v1/fees/mempool-blocks': [
    { blockSize: 1_402_881, blockVSize: 997_431, nTx: 2841, totalFees: 14_882_301, medianFee: 13.4, feeRange: [4.1, 8.2, 11.0, 13.4, 18.7, 24.9, 61.2] },
    { blockSize: 1_399_204, blockVSize: 996_002, nTx: 3120, totalFees: 9_120_774, medianFee: 8.1, feeRange: [3.0, 5.2, 7.1, 8.1, 10.4, 13.8, 22.6] },
    { blockSize: 1_401_119, blockVSize: 998_210, nTx: 3488, totalFees: 6_002_118, medianFee: 5.2, feeRange: [2.1, 3.4, 4.6, 5.2, 6.8, 8.9, 14.1] },
  ],

  '/api/v1/blocks': [
    { id: BLOCK_HASH, height: 887_412, version: 536_870_912, timestamp: 1_772_100_000, tx_count: 3_104, size: 1_612_884, weight: 3_993_112, merkle_root: TXID_A, previousblockhash: TXID_B, mediantime: 1_772_099_400, nonce: 1_884_223_901, bits: 386_101_681, difficulty: 110_568_428_300_952, extras: { totalFees: 12_884_901, medianFee: 11.2, feeRange: [1, 4, 8, 11, 17, 25, 88], reward: 325_884_901, pool: { id: 111, name: 'Universe Pool', slug: 'universe-pool' }, avgFeeRate: 12, coinbaseRaw: '', orphans: [], matchRate: 99.4, expectedFees: 12_700_000, expectedWeight: 3_992_000, similarity: 0.994 } },
    { id: TXID_B, height: 887_411, version: 536_870_912, timestamp: 1_772_099_400, tx_count: 2_881, size: 1_598_112, weight: 3_988_004, merkle_root: TXID_C, previousblockhash: TXID_C, mediantime: 1_772_098_800, nonce: 774_223_100, bits: 386_101_681, difficulty: 110_568_428_300_952, extras: { totalFees: 9_112_004, medianFee: 8.4, feeRange: [1, 3, 6, 8, 12, 19, 61], reward: 322_112_004, pool: { id: 112, name: 'Orbit Mining', slug: 'orbit-mining' }, avgFeeRate: 9, coinbaseRaw: '', orphans: [], matchRate: 98.8, expectedFees: 9_000_000, expectedWeight: 3_987_000, similarity: 0.988 } },
  ],

  '/api/v1/difficulty-adjustment': {
    progressPercent: 62.4,
    difficultyChange: 3.18,
    estimatedRetargetDate: 1_772_700_000_000,
    remainingBlocks: 758,
    remainingTime: 447_600_000,
    previousRetarget: -1.42,
    previousTime: 1_771_400_000,
    nextRetargetHeight: 888_170,
    timeAvg: 590_000,
    adjustedTimeAvg: 588_000,
    timeOffset: 0,
    expectedBlocks: 1_290,
  },

  '/api/v1/statistics/2h': buildMempoolStats(),

  // Four real ones from the live list, 26 December 2026: a chain of six, mined and still waiting.
  '/api/v1/replacements': [{"tx": {"txid": "f7f3ea9abf884890e7543e7847ffed9ee0573e11e8b5abfcc7dc52344f82c08f", "fee": 1276, "vsize": 636.25, "value": 1827824, "rate": 2.0055009823182712, "time": 1798283971, "rbf": true, "fullRbf": false}, "time": 1798283971, "fullRbf": false, "replaces": [{"tx": {"txid": "0c110f6d9b071440b01ee0bd16abe000028fe4c143312fc7fe40487b3b71bded", "fee": 1151, "vsize": 574.25, "value": 1827949, "rate": 2.00435350457118, "time": 1798283868, "rbf": true, "fullRbf": false}, "time": 1798283868, "fullRbf": false, "replaces": [{"tx": {"txid": "c0f48e307495ea7b30ecb604a8b6731b631e2d950c4ada9bf280c19e4ce26633", "fee": 1088, "vsize": 543.25, "value": 1828012, "rate": 2.0027611596870685, "time": 1798283838, "rbf": true}, "time": 1798283838, "interval": 30, "fullRbf": false, "replaces": []}], "interval": 103}]}, {"tx": {"txid": "456d06130192cbcd24dbbe092f69677a2954daed37e4e6824324ee05c46da5ff", "fee": 181, "vsize": 152.25, "value": 138134, "rate": 1.1888341543513958, "time": 1798283744, "rbf": false, "fullRbf": true}, "time": 1798283744, "fullRbf": true, "replaces": [{"tx": {"txid": "c90bc1b0e96615bfe09e96eee10b0dab99c83d090bd53ed4735c05233967701a", "fee": 148, "vsize": 152.25, "value": 138167, "rate": 0.9720853858784894, "time": 1798283086, "rbf": false, "fullRbf": true}, "time": 1798283086, "fullRbf": true, "replaces": [{"tx": {"txid": "22f2f9ae053cfc102d33d4d60332f71f48f6c5de5320a5d334b44b68d9426cca", "fee": 115, "vsize": 152.25, "value": 138200, "rate": 0.7553366174055829, "time": 1798282522, "rbf": false, "fullRbf": true}, "time": 1798282522, "fullRbf": true, "replaces": [{"tx": {"txid": "e4d2c62db7d10dbdf04c57f978e797c2ad41bc6d24041514045704c3a73c1958", "fee": 82, "vsize": 152.25, "value": 138233, "rate": 0.5385878489326765, "time": 1798280452, "rbf": false, "fullRbf": true}, "time": 1798280452, "fullRbf": true, "replaces": [{"tx": {"txid": "4cecc58ca0a280185872c738d958a4e9e54a4abacdfde39dd7144a69353a9112", "fee": 49, "vsize": 152.25, "value": 138266, "rate": 0.3218390804597701, "time": 1798280393, "rbf": false, "fullRbf": true}, "time": 1798280393, "fullRbf": true, "replaces": [{"tx": {"txid": "332e6ed6cce179b7eadc191c668467a63e1a8f83bbaf66f8836fc11a8d24d00a", "fee": 16, "vsize": 152.25, "value": 138299, "rate": 0.10509031198686371, "time": 1798280280, "rbf": false}, "time": 1798280280, "interval": 113, "fullRbf": true, "replaces": []}], "interval": 59}], "interval": 2070}], "interval": 564}], "interval": 658}]}, {"tx": {"txid": "82c8ce7bb76459fd64fb78503a6561d3076dd50db026252bb8069d878d5ab0e4", "fee": 282, "vsize": 140.5, "value": 177933, "rate": 1.4158790170132325, "time": 1798283696, "rbf": true, "fullRbf": false, "mined": true}, "time": 1798283696, "fullRbf": false, "replaces": [{"tx": {"txid": "17201be4ddfc5cbd55053aeee0d3c2659ad6d3426d094a3c9ba7db9bd4b6366d", "fee": 141, "vsize": 140.5, "value": 178074, "rate": 1.00355871886121, "time": 1798283440, "rbf": true}, "time": 1798283440, "interval": 256, "fullRbf": false, "replaces": []}], "mined": true}, {"tx": {"txid": "8ce3ded9ab8e36523ac2530776236309927508e1ae75c6ecddb4d2a56d596fcc", "fee": 282, "vsize": 140.25, "value": 769311, "rate": 2.0106951871657754, "time": 1798283593, "rbf": true, "fullRbf": false, "mined": true}, "time": 1798283593, "fullRbf": false, "replaces": [{"tx": {"txid": "aad91863da85dac46d7d41030341e996144eb26c67bbeda2cff6fff6144a1fdf", "fee": 141, "vsize": 140.25, "value": 769452, "rate": 1.0053475935828877, "time": 1798283289, "rbf": true}, "time": 1798283289, "interval": 304, "fullRbf": false, "replaces": []}], "mined": true}],
  'rbf-latest-summary': [
    { txid: TXID_A, oldFee: 1_410, newFee: 4_120, oldVsize: 141, newVsize: 141, mined: false, fullRbf: false },
    { txid: TXID_C, oldFee: 2_470, newFee: 9_880, oldVsize: 247, newVsize: 247, mined: true, fullRbf: true },
    { txid: TXID_B, oldFee: 880, newFee: 3_960, oldVsize: 220, newVsize: 220, mined: false, fullRbf: false },
  ],

  '/api/mempool/recent': [
    { txid: TXID_A, fee: 4_120, vsize: 141, value: 1_882_004 },
    { txid: TXID_B, fee: 1_988, vsize: 222, value: 44_120_887 },
    { txid: TXID_C, fee: 9_880, vsize: 247, value: 12_004_881 },
  ],

  '/api/v1/mining/pools/1w': {
    pools: [
      { poolId: 111, name: 'Universe Pool', link: '', blockCount: 214, rank: 1, emptyBlocks: 0, slug: 'universe-pool', avgMatchRate: 99.2, avgFeeDelta: '0.004', poolUniqueId: 111 },
      { poolId: 112, name: 'Orbit Mining', link: '', blockCount: 188, rank: 2, emptyBlocks: 1, slug: 'orbit-mining', avgMatchRate: 98.6, avgFeeDelta: '0.006', poolUniqueId: 112 },
    ],
    blockCount: 402,
    lastEstimatedHashrate: 812_004_881_002_991_000_000,
  },

  // The mining dashboard's hashrate and difficulty panels.
  //
  // Without these the right half of the Mining route rendered as skeletons and
  // a spinner in every screenshot, so half of one of the thirteen reviewed
  // routes was never reviewed at all.
  '/api/v1/mining/hashrate/3d': buildHashrateSeries(),
  '/api/v1/mining/hashrate/1w': buildHashrateSeries(),
  '/api/v1/mining/hashrate/1m': buildHashrateSeries(),
  '/api/v1/mining/hashrate/3m': buildHashrateSeries(),
  '/api/v1/mining/hashrate/6m': buildHashrateSeries(),
  '/api/v1/mining/hashrate/1y': buildHashrateSeries(),
  '/api/v1/mining/hashrate/2y': buildHashrateSeries(),
  '/api/v1/mining/hashrate/3y': buildHashrateSeries(),
  '/api/v1/mining/hashrate/all': buildHashrateSeries(),
  '/api/v1/mining/hashrate/pools/1y': buildHashrateSeries(),
  '/api/v1/mining/hashrate': buildHashrateSeries(),
  '/api/v1/mining/difficulty-adjustments/1m': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/3m': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/6m': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/1y': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/2y': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/3y': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments/all': buildDifficultyAdjustments(),
  '/api/v1/mining/difficulty-adjustments': buildDifficultyAdjustments(),

  // Two real orphaned blocks, from the public chain.
  '/api/v1/stale-tips': [
    {
      height: 975625,
      hash: '00000000000000000000a5897610c16b81d023839a071a75a46eceefac6c68bc',
      branchlen: 0,
      status: 'valid-fork',
      stale: {
        id: '00000000000000000000a5897610c16b81d023839a071a75a46eceefac6c68bc',
        height: 975625,
        version: 547356672,
        timestamp: 1794539252,
        bits: 386000300,
        nonce: 500244927,
        difficulty: 148364561003867.4,
        merkle_root: '6d400a2514f69c2a6e5566ea823ff4e97f82599d78f672ffc961ccc733777a4c',
        tx_count: 4269,
        size: 1736989,
        weight: 3992545,
        previousblockhash: '00000000000000000000ed967992625f2d2009d06eb085bb124d81dded974042',
        mediantime: 1794536994,
        stale: true,
        extras: {
          reward: 315062536,
          coinbaseRaw: '0309e30e04fc70f47e2f466f756e6472792055534120506f6f6c202364726f70676f6c642f5b8d8bd90000ac6afc970100',
          orphans: [
            {
              height: 975625,
              hash: '00000000000000000000a5897610c16b81d023839a071a75a46eceefac6c68bc',
              status: 'valid-fork',
              prevhash: '00000000000000000000ed967992625f2d2009d06eb085bb124d81dded974042',
            },
          ],
          medianFee: 1.1003582443994422,
          feeRange: [0, 0, 0, 0.12208258527827648, 2, 3.303670745272525, 10.621004566210045],
          totalFees: 2539225,
          avgFee: 594.8055750761303,
          avgFeeRate: 2.5439663172237257,
          utxoSetChange: 0,
          avgTxSize: 406.88,
          totalInputs: 8345,
          totalOutputs: 9974,
          totalOutputAmt: 1096113170024,
          segwitTotalTxs: 0,
          segwitTotalSize: 0,
          segwitTotalWeight: 0,
          virtualSize: 998136.25,
          coinbaseAddress: 'bc1qtm7ye0wm085hhv88japwkalmwkt3amec5z9c7a3unv05tfg6y2pstr3xfz',
          coinbaseAddresses: ['bc1qtm7ye0wm085hhv88japwkalmwkt3amec5z9c7a3unv05tfg6y2pstr3xfz'],
          coinbaseSignature: 'OP_0 OP_PUSHBYTES_32 5efc4cbddb79e97bb0e79742eb77fb75971eef38a08b8f763c9b1f45a51a2283',
          coinbaseSignatureAscii: '	ãüpô~/Foundry USA Pool #dropgold/[Ù  ¬jü ',
          header: '0000a020424097eddd814d12bb85b06ed009202d5f62927996ed000000000000000000004c7a7733c7cc61c9ff72f6789d59827fe9f43f82ea66556e2a9cf614250a406df47ef66aace50117bf21d11d',
          utxoSetSize: null,
          totalInputAmt: null,
          pool: { id: 111, name: 'Foundry USA', slug: 'foundryusa', minerNames: null },
          matchRate: null,
          expectedFees: null,
          expectedWeight: null,
        },
        canonical: '00000000000000000000aebbaa67e0db90895a6dcf73f615b121af2e1d95b729',
      },
      canonical: {
        id: '00000000000000000000aebbaa67e0db90895a6dcf73f615b121af2e1d95b729',
        height: 975625,
        version: 661135360,
        timestamp: 1794539333,
        bits: 386000300,
        nonce: 1247939842,
        difficulty: 148364561003867.4,
        merkle_root: 'd3446d535e6001d8944b0b2bb5b657dab2b3429879299ddd5ea252fefc33cd8a',
        tx_count: 4347,
        size: 1742359,
        weight: 3994681,
        previousblockhash: '00000000000000000000ed967992625f2d2009d06eb085bb124d81dded974042',
        mediantime: 1794536994,
        extras: {
          totalFees: 2533030,
          medianFee: 1,
          feeRange: [0, 0, 0, 1, 2, 4, 149],
          reward: 315033030,
          pool: { id: 115, name: 'MARA Pool', slug: 'marapool', minerNames: null },
          avgFee: 582,
          avgFeeRate: 2,
          coinbaseRaw: '0309e30e04e37ef66a7c204d415241204d61646520696e2055534120f09f87baf09f87b8207c76303513d43118d80000000000ffffffff',
          coinbaseAddress: '32i1m6gNcSHwiPX9nfTNXVjme9j5DU8y5g',
          coinbaseAddresses: ['32i1m6gNcSHwiPX9nfTNXVjme9j5DU8y5g'],
          coinbaseSignature: 'OP_HASH160 OP_PUSHBYTES_20 0b2867e31c2c5e8ebb55631eececd31da8e25108 OP_EQUAL',
          coinbaseSignatureAscii: '	ãã~öj| MARA Made in USA ðºð¸ |v05Ô1Ø     ÿÿÿÿ',
          avgTxSize: 400.75,
          totalInputs: 8390,
          totalOutputs: 9979,
          totalOutputAmt: 1053476438439,
          medianFeeAmt: null,
          feePercentiles: null,
          segwitTotalTxs: 4243,
          segwitTotalSize: 1677941,
          segwitTotalWeight: 3737117,
          header: '00206827424097eddd814d12bb85b06ed009202d5f62927996ed000000000000000000008acd33fcfe52a25edd9d29799842b3b2da57b6b52b0b4b94d801605e536d44d3457ff66aace50117020d624a',
          utxoSetChange: 1589,
          utxoSetSize: null,
          totalInputAmt: null,
          virtualSize: 998670.25,
          firstSeen: null,
          orphans: [
            {
              height: 975625,
              hash: '00000000000000000000a5897610c16b81d023839a071a75a46eceefac6c68bc',
              status: 'valid-fork',
              prevhash: '00000000000000000000ed967992625f2d2009d06eb085bb124d81dded974042',
            },
          ],
          matchRate: null,
          expectedFees: null,
          expectedWeight: null,
        },
      },
    },
    {
      height: 974400,
      hash: '000000000000000000005c1f917e558adf7d182c64a5f397241bbae68829be6c',
      branchlen: 0,
      status: 'valid-fork',
      stale: {
        id: '000000000000000000005c1f917e558adf7d182c64a5f397241bbae68829be6c',
        height: 974400,
        version: 629743616,
        timestamp: 1793719639,
        bits: 386000300,
        nonce: 2841015840,
        difficulty: 148364561003867.4,
        merkle_root: '34eee7d512006a7c52f3b0f9c863ba602acfa8273bf7852c888b3c9219c6cf31',
        tx_count: 3753,
        size: 1623015,
        weight: 3993096,
        previousblockhash: '00000000000000000001c920345e04ab6db93265d3357023afd8b4c0bcc4c33c',
        mediantime: 1793716376,
        stale: true,
        extras: {
          reward: 317642484,
          coinbaseRaw: '0340de0e05c1e957fd002f466f756e6472792055534120506f6f6c202364726f70676f6c642f2d0f30660000a3e9940e0000',
          orphans: [
            {
              height: 974400,
              hash: '000000000000000000005c1f917e558adf7d182c64a5f397241bbae68829be6c',
              status: 'valid-fork',
              prevhash: '00000000000000000001c920345e04ab6db93265d3357023afd8b4c0bcc4c33c',
            },
          ],
          medianFee: 4.005012409358086,
          feeRange: [1.011965811965812, 3, 3.016042780748663, 3.8597475455820476, 4.995475113122172, 7.202441505595117, 44.15846338535414],
          totalFees: 5142484,
          avgFee: 1370.2328803623768,
          avgFeeRate: 5.1513752737224445,
          utxoSetChange: 0,
          avgTxSize: 432.46000000000004,
          totalInputs: 7838,
          totalOutputs: 10904,
          totalOutputAmt: 1871856828515,
          segwitTotalTxs: 0,
          segwitTotalSize: 0,
          segwitTotalWeight: 0,
          virtualSize: 998274,
          coinbaseAddress: 'bc1qtm7ye0wm085hhv88japwkalmwkt3amec5z9c7a3unv05tfg6y2pstr3xfz',
          coinbaseAddresses: ['bc1qtm7ye0wm085hhv88japwkalmwkt3amec5z9c7a3unv05tfg6y2pstr3xfz'],
          coinbaseSignature: 'OP_0 OP_PUSHBYTES_32 5efc4cbddb79e97bb0e79742eb77fb75971eef38a08b8f763c9b1f45a51a2283',
          coinbaseSignatureAscii: '@ÞÁéWý /Foundry USA Pool #dropgold/-0f  £é  ',
          header: '002089253cc3c4bcc0b4d8af237035d36532b96dab045e3420c90100000000000000000031cfc619923c8b882c85f73b27a8cf2a60ba63c8f9b0f3527c6a0012d5e7ee3457fde96aace50117207656a9',
          utxoSetSize: null,
          totalInputAmt: null,
          pool: { id: 111, name: 'Foundry USA', slug: 'foundryusa', minerNames: null },
          matchRate: null,
          expectedFees: null,
          expectedWeight: null,
        },
        canonical: '000000000000000000018b7c42b80b3ef0c336e351d069c8d524fed28880a823',
      },
      canonical: {
        id: '000000000000000000018b7c42b80b3ef0c336e351d069c8d524fed28880a823',
        height: 974400,
        version: 537395200,
        timestamp: 1793719655,
        bits: 386000300,
        nonce: 1268485540,
        difficulty: 148364561003867.4,
        merkle_root: 'bac13573bed2e12528f0910a4dfe17a2cf2c63a9c885c8382abe9fb15a759c6c',
        tx_count: 3750,
        size: 1630486,
        weight: 3997810,
        previousblockhash: '00000000000000000001c920345e04ab6db93265d3357023afd8b4c0bcc4c33c',
        mediantime: 1793716376,
        extras: {
          totalFees: 5105583,
          medianFee: 3,
          feeRange: [0, 2, 3, 3, 5, 6, 1003],
          reward: 317605583,
          pool: { id: 36, name: 'F2Pool', slug: 'f2pool', minerNames: null },
          avgFee: 1361,
          avgFeeRate: 5,
          coinbaseRaw: '0340de0e2cfabe6d6d1b50b42bdc6d13bd69e48287ffe3e9f1ebd5f3c434a9183469bff6a98d0c379f10000000f09f909f092f4632506f6f6c2f7300000000000000000000000000000000000000000000000000000000000000000000000500bc2b0000',
          coinbaseAddress: '1K6KoYC69NnafWJ7YgtrpwJxBLiijWqwa6',
          coinbaseAddresses: ['1K6KoYC69NnafWJ7YgtrpwJxBLiijWqwa6', '1AfCc4F9c4VTYSE31PUe2kUEKs6ZxiDjxm'],
          coinbaseSignature: 'OP_DUP OP_HASH160 OP_PUSHBYTES_20 c6740a12d0a7d556f89782bf5faf0e12cf25a639 OP_EQUALVERIFY OP_CHECKSIG',
          coinbaseSignatureAscii: '@Þ,ú¾mmP´+Üm½iäÿãéñëÕóÄ4©4i¿ö©7   ð	/F2Pool/s                                    ¼+  ',
          avgTxSize: 434.64,
          totalInputs: 7907,
          totalOutputs: 10846,
          totalOutputAmt: 1895264374338,
          medianFeeAmt: null,
          feePercentiles: null,
          segwitTotalTxs: 3533,
          segwitTotalSize: 1557119,
          segwitTotalWeight: 3704450,
          header: '000008203cc3c4bcc0b4d8af237035d36532b96dab045e3420c9010000000000000000006c9c755ab19fbe2a38c885c8a9632ccfa217fe4d0a91f02825e1d2be7335c1ba67fde96aace50117a48d9b4b',
          utxoSetChange: 2939,
          utxoSetSize: null,
          totalInputAmt: null,
          virtualSize: 999452.5,
          firstSeen: null,
          orphans: [
            {
              height: 974400,
              hash: '000000000000000000005c1f917e558adf7d182c64a5f397241bbae68829be6c',
              status: 'valid-fork',
              prevhash: '00000000000000000001c920345e04ab6db93265d3357023afd8b4c0bcc4c33c',
            },
          ],
          matchRate: null,
          expectedFees: null,
          expectedWeight: null,
        },
      },
    },
  ],

  '/api/v1/universe/protocols': {
    registryVersion: '2026.08.1',
    protocols: [
      { id: 'ordinals', protocolId: 'ordinals', displayName: 'Ordinals', chain: 'bitcoin', family: 'inscriptions', releaseStatus: 'production_verified', authority: 'ord 0.29', coverage: { fromHeight: 767_430, toHeight: 887_412 } },
      { id: 'runes', protocolId: 'runes', displayName: 'Runes', chain: 'bitcoin', family: 'fungible', releaseStatus: 'production_verified', authority: 'ord 0.29', coverage: { fromHeight: 840_000, toHeight: 887_412 } },
      { id: 'alkanes', protocolId: 'alkanes', displayName: 'Alkanes', chain: 'bitcoin', family: 'contracts', releaseStatus: 'verified_read_only', authority: 'metashrew', coverage: { fromHeight: 880_000, toHeight: 887_412 } },
      { id: 'stamps', protocolId: 'stamps', displayName: 'Stamps', chain: 'bitcoin', family: 'inscriptions', releaseStatus: 'experimental', authority: 'stampchain', coverage: { fromHeight: 779_652, toHeight: 886_900 } },
      { id: 'atomicals', protocolId: 'atomicals', displayName: 'Atomicals', chain: 'bitcoin', family: 'fungible', releaseStatus: 'blocked', authority: null, coverage: null },
    ],
  },

  '/api/v1/universe/sources': {
    generatedAt: '2026-09-06T05:30:00Z',
    sources: [
      {
        authorityId: 'ord 0.29',
        chain: 'bitcoin',
        network: 'mainnet',
        protocols: ['ordinals', 'runes'],
        ready: true,
        status: 'ready',
        checkpoint: {
          chain: 'bitcoin',
          network: 'mainnet',
          heightAtomic: '887412',
          blockHash: BLOCK_HASH,
          observedAt: '2026-09-06T05:28:00Z',
        },
        checkedAt: '2026-09-06T05:29:00Z',
        lagBlocks: '0',
        lastSuccessAt: '2026-09-06T05:29:00Z',
        consecutiveFailures: 0,
      },
      {
        authorityId: 'index-ordinals',
        chain: 'bitcoin',
        network: 'mainnet',
        protocols: ['ordinals'],
        ready: true,
        status: 'ready',
        checkpoint: {
          chain: 'bitcoin',
          network: 'mainnet',
          heightAtomic: '887412',
          blockHash: BLOCK_HASH,
          observedAt: '2026-09-06T05:28:00Z',
        },
        checkedAt: '2026-09-06T05:29:00Z',
        lagBlocks: '0',
        lastSuccessAt: '2026-09-06T05:29:00Z',
        consecutiveFailures: 0,
      },
      {
        authorityId: 'metashrew',
        chain: 'bitcoin',
        network: 'mainnet',
        protocols: ['alkanes'],
        ready: true,
        status: 'ready',
        checkpoint: {
          chain: 'bitcoin',
          network: 'mainnet',
          heightAtomic: '887412',
          blockHash: BLOCK_HASH,
          observedAt: '2026-09-06T05:28:00Z',
        },
        checkedAt: '2026-09-06T05:29:00Z',
        lagBlocks: '0',
        lastSuccessAt: '2026-09-06T05:29:00Z',
        consecutiveFailures: 0,
      },
      {
        authorityId: 'stampchain',
        chain: 'bitcoin',
        network: 'mainnet',
        protocols: ['stamps'],
        ready: true,
        status: 'ready',
        checkpoint: {
          chain: 'bitcoin',
          network: 'mainnet',
          heightAtomic: '886900',
          blockHash: BLOCK_HASH,
          observedAt: '2026-09-06T05:28:00Z',
        },
        checkedAt: '2026-09-06T05:29:00Z',
        lagBlocks: '512',
        lastSuccessAt: '2026-09-06T05:29:00Z',
        consecutiveFailures: 0,
      },
    ],
  },

  // The release identity the /source page publishes.
  //
  // It arrives over the socket for the header, but the source page asks for it
  // over REST, and that route had no fixture. So the one page whose entire job
  // is to say which commit is running rendered with an empty release and an
  // empty backend in every screenshot, and nobody reviewing the matrix could
  // have seen that it works.
  '/api/v1/backend-info': {
    hostname: 'universe-explorer',
    version: '3.3.1',
    gitCommit: 'fixture0',
    lightning: false,
    backend: 'electrum',
    coreVersion: '/Satoshi:31.0.0/',
  },

  '/api/v1/universe/pulse': {
    checked: 512,
    authorityAnswering: true,
    counts: { ordinals: 41, runes: 12, alkanes: 3, stamps: 0 },
  },
};

/**
 * A confirmed transaction, its status, and the block it landed in.
 *
 * Shaped so the detail page has something real to lay out: several inputs, a
 * payment output and a change output, and a fee that matches the difference.
 */
export const detailFixtures = {
  [`/api/tx/${TXID_A}`]: buildTransaction(),
  [`/api/tx/${TXID_A}/status`]: { confirmed: true, block_height: 887_412, block_hash: BLOCK_HASH, block_time: 1_772_100_000 },
  [`/api/tx/${TXID_A}/outspends`]: [{ spent: false }, { spent: false }],
  // The pulse feed opens the replaced and mined transactions it lists.
  [`/api/tx/${TXID_B}`]: { ...buildTransaction(), txid: TXID_B },
  [`/api/tx/${TXID_C}`]: { ...buildTransaction(), txid: TXID_C },
  [`/api/v1/tx/${TXID_A}/rbf`]: { replacements: null, replaces: [] },
  [`/api/v1/tx/${TXID_A}/cached`]: null,
  [`/api/block/${BLOCK_HASH}`]: fixtures['/api/v1/blocks'][0],
  [`/api/block/${BLOCK_HASH}/txids`]: [TXID_A, TXID_B, TXID_C],
  [`/api/v1/block/${BLOCK_HASH}/summary`]: buildBlockSummary(),
  [`/api/block/${BLOCK_HASH}/txs/0`]: buildBlockPage(),
  [`/api/v1/block/${BLOCK_HASH}`]: fixtures['/api/v1/blocks'][0],

  // The second block on the chain strip, answered as fully as the first.
  //
  // The block page asks for the neighbouring block's transactions, and only
  // the first block was pinned, so that request fell through to the empty-list
  // fallback and one skeleton on the page waited for it forever. It is the
  // same class of gap as the address sub-routes: a prefix match that answers
  // with the wrong thing, or nothing, keeps a page in a loading state that no
  // screenshot can distinguish from a slow one.
  [`/api/block/${TXID_B}`]: fixtures['/api/v1/blocks'][1],
  [`/api/v1/block/${TXID_B}`]: fixtures['/api/v1/blocks'][1],
  [`/api/block/${TXID_B}/txids`]: [TXID_C, TXID_A],
  [`/api/block/${TXID_B}/txs/0`]: buildBlockPage(),
  [`/api/v1/block/${TXID_B}/summary`]: buildBlockSummary(),
  '/api/txs/outspends': [[{ spent: false }, { spent: false }]],
  [`/api/v1/cpfp/${TXID_A}`]: { ancestors: [], descendants: [], bestDescendant: null, effectiveFeePerVsize: 19.7, sigops: 2, adjustedVsize: 209 },
  '/api/v1/historical-price': { prices: [{ time: 1_772_100_000, USD: 96_400 }], exchangeRates: { USDEUR: 0.92, USDGBP: 0.79, USDCAD: 1.36, USDCHF: 0.88, USDAUD: 1.5, USDJPY: 155 } },
  '/api/v1/mining/pools/24h': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/3d': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/1m': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/3m': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/6m': fixtures['/api/v1/mining/pools/1w'],
  // Every window the pools panel can ask for. 1m was missing, so the transaction
  // page's request fell through to the static server, was answered with
  // index.html, and failed JSON parsing: an uncaught HttpErrorResponse on every
  // transaction screenshot, in both themes and both viewports.
  '/api/v1/mining/pools/24h': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/3d': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/1m': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/3m': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/6m': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/1y': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/2y': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/3y': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools/all': fixtures['/api/v1/mining/pools/1w'],
  '/api/v1/mining/pools': fixtures['/api/v1/mining/pools/1w'],
  // The Universe authority answers for this transaction: one proven output
  // position, so the flow has something real to lay out rather than only
  // ever being reviewed in its empty state.
  [`/api/v1/universe/transactions/${TXID_A}`]: {
    txid: TXID_A,
    status: 'confirmed',
    complete: true,
    coinbase: false,
    unknownAttachmentCount: 0,
    outOfCoverageCount: 0,
    inputs: [
      { vout: 0, asset: { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', name: 'UNIVERSE' }, quantityAtomic: '125000000000', valueSatsAtomic: '1200000', ownerAddress: ADDRESS, evidence: { authorityId: 'ord 0.29', coverage: 'complete' } },
    ],
    outputs: [
      { vout: 0, asset: { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', name: 'UNIVERSE' }, quantityAtomic: '100000000000', valueSatsAtomic: '1500000', ownerAddress: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', evidence: { authorityId: 'ord 0.29', coverage: 'complete' } },
      { vout: 1, asset: { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', name: 'UNIVERSE' }, quantityAtomic: '25000000000', valueSatsAtomic: '395884', ownerAddress: ADDRESS, evidence: { authorityId: 'ord 0.29', coverage: 'complete' } },
    ],
    actions: [{ id: 'runes', protocolId: 'runes', actionType: 'transfer', asset: { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', name: 'UNIVERSE' }, quantityAtomic: '100000000000' }],
    sourceEvidence: [{ authorityId: 'ord 0.29', coverage: 'complete', checkpoint: { heightAtomic: '887412' } }],
  },
  // The asset summary for the same transaction.
  //
  // This fixture was missing, and the router falls back to a prefix match, so
  // the summary endpoint was being served the detailed flow payload above. The
  // panel correctly rejected it as the wrong schema and rendered its error
  // state, which meant every transaction and address screenshot reviewed the
  // panel's failure rather than the panel. An exact path wins over the prefix
  // fallback, so registering it here is what actually covers the panel.
  //
  // It is deliberately not conclusive: one protocol answered and one has no
  // reader, so `totalCount` is null. A fixture that stated a total while a
  // roster protocol went unread would be internally inconsistent, and the
  // decoder rejects exactly that.
  [`/api/v1/universe/transactions/${TXID_A}/assets`]: {
    schemaVersion: 'universe-transaction-asset-summary-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    txid: TXID_A,
    status: 'confirmed',
    assets: [
      {
        chain: 'bitcoin',
        network: 'mainnet',
        protocolId: 'runes',
        assetId: 'UNIVERSE.RUNE',
        ruleset: null,
        assetKind: 'fungible',
        displayName: 'UNIVERSE',
        ticker: 'UNIVERSE',
        decimals: 8,
        logo: null,
        inputs: { quantityAtomic: '125000000000', positionCountAtomic: '1', complete: true },
        outputs: { quantityAtomic: '125000000000', positionCountAtomic: '2', complete: true },
        effects: [
          {
            eventId: `${TXID_A}:runes:0`,
            actionType: 'transfer',
            quantityAtomic: '100000000000',
            accepted: true,
            evidence: {
              authorityId: 'ord 0.29',
              protocolId: 'runes',
              coverage: 'complete',
              checkedAt: '2026-09-19T00:00:00.000Z',
              checkpoint: {
                chain: 'bitcoin',
                network: 'mainnet',
                heightAtomic: '887412',
                blockHash: BLOCK_HASH,
                reorgEpoch: '0',
                observedAt: '2026-09-19T00:00:00.000Z',
              },
            },
          },
        ],
        evidence: [
          {
            authorityId: 'ord 0.29',
            protocolId: 'runes',
            coverage: 'complete',
            checkedAt: '2026-09-19T00:00:00.000Z',
            checkpoint: {
              chain: 'bitcoin',
              network: 'mainnet',
              heightAtomic: '887412',
              blockHash: BLOCK_HASH,
              reorgEpoch: '0',
              observedAt: '2026-09-19T00:00:00.000Z',
            },
          },
        ],
      },
    ],
    perProtocolCoverage: [
      { id: 'runes', protocolId: 'runes', chain: 'bitcoin', network: 'mainnet', state: 'complete', reason: 'reader-answered' },
      { id: 'stamps', protocolId: 'stamps', chain: 'bitcoin', network: 'mainnet', state: 'unconfigured', reason: 'no-transaction-reader' },
    ],
    counts: {
      fungibleTypeCountAtomic: '1',
      collectibleItemCountAtomic: '0',
      otherAssetCountAtomic: '0',
      protocolCountAtomic: '1',
      knownCountAtomic: '1',
      totalCount: null,
    },
    retryAfterSeconds: 5,
    checkpoint: {
      chain: 'bitcoin',
      network: 'mainnet',
      heightAtomic: '887412',
      blockHash: BLOCK_HASH,
      reorgEpoch: '0',
      observedAt: '2026-09-19T00:00:00.000Z',
    },
  },
  '/api/v1/mining/hashrate/3d': { hashrates: [{ timestamp: 1_772_000_000, avgHashrate: 8.1e20 }], difficulty: [{ timestamp: 1_772_000_000, difficulty: 1.1e14, height: 887_000 }], currentHashrate: 8.12e20, currentDifficulty: 1.105e14 },
  '/api/v1/mining/reward-stats/144': { startBlock: 887_268, endBlock: 887_412, totalReward: '46_800_000_000'.replace(/_/g, ''), totalFee: '1_400_000_000'.replace(/_/g, ''), totalTx: '412_004'.replace(/_/g, '') },
  '/api/v1/mining/blocks/fees/1w': [{ avgHeight: 887_000, timestamp: 1_772_000_000, avgFees: 12_884_901 }],
  '/api/v1/difficulty-adjustments/1m': [[1_772_000_000, 887_000, 1.1e14, 3.18]],
  // The historical price the address and transaction pages ask for when they
  // show a fiat figure beside a base-coin amount. Missing, so it was answered
  // with index.html and raised an uncaught parse failure on every address
  // screenshot. The asset panels state no fiat value of their own; this is the
  // surrounding page's request.
  '/api/v1/historical-price': {
    prices: [{ time: 1_772_100_000, USD: 84_000, EUR: 78_000, GBP: 66_000, CAD: 114_000, CHF: 74_000, AUD: 126_000, JPY: 12_600_000 }],
    exchangeRates: { USDEUR: 0.93, USDGBP: 0.79, USDCAD: 1.36, USDCHF: 0.88, USDAUD: 1.5, USDJPY: 150 },
  },
  '/api/v1/capabilities': {
    schemaVersion: 'capabilities-v1',
    features: {
      addressLookup: {
        enabled: true,
        routesRegistered: true,
        state: 'ready',
        indexedTip: 880000,
        bitcoinCoreTip: 880000,
        lagBlocks: 0,
        degradedReason: null,
      },
    },
  },
  // Assets & Protocol Activity for the block above.
  //
  // Unregistered, so the panel fell to its error state and the capture gate
  // failed the block route on an unmatched request. It reports the one Runes
  // transfer the transaction fixtures already prove for TXID_A, an Ordinals
  // read that found nothing, and BRC-20 as not block-readable, which is why
  // the block is partial rather than complete. The events route is pinned
  // exactly because the summary path would otherwise prefix-match it.
  ...blockAssetActivity({
    chain: 'bitcoin',
    hash: BLOCK_HASH,
    height: '887412',
    transactions: '3104',
    protocols: [
      blockProtocol('runes', 'Runes', 'fungible', 'ord', ['transfer', 'output-position', 'output-position']),
      blockProtocol('ordinals', 'Ordinals', 'inscription', 'ord', []),
      { ...blockProtocol('brc20', 'BRC-20', 'fungible', null, []), releaseStatus: 'BLOCKED', state: 'not-block-readable', negativeCompleteness: false },
    ],
    events: [
      blockEvent('bitcoin', 'runes', 'action', 'transfer', TXID_A, 0, { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', displayName: 'UNIVERSE', assetKind: 'fungible' }, '100000000000', [`${TXID_B}:0`], [`${TXID_A}:0`], 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', ADDRESS, 'ord'),
      blockEvent('bitcoin', 'runes', 'output-position', 'present-at-output', TXID_A, 0, { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', displayName: 'UNIVERSE', assetKind: 'fungible' }, '100000000000', [], [`${TXID_A}:0`], 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', null, 'ord'),
      blockEvent('bitcoin', 'runes', 'output-position', 'present-at-output', TXID_A, 0, { id: 'runes', protocolId: 'runes', assetId: 'UNIVERSE.RUNE', displayName: 'UNIVERSE', assetKind: 'fungible' }, '25000000000', [], [`${TXID_A}:1`], ADDRESS, null, 'ord'),
    ],
  }),
  // The ordinal asset inventory for the transaction, block and address pages.
  //
  // All three were unregistered, so each inventory panel rendered its error
  // state. The inventory roster is the ordinal family (Ordinals, rare sats,
  // names, BRC-20 and the rest), not Runes, and none of these fixtures carry an
  // inscription, a rare sat or an ordinal token balance: the honest populated
  // answer is a complete read that found nothing. The address page walks its
  // two outputs, so its page says 2 of 2.
  [`/api/v1/universe/inventory/transactions/${TXID_A}`]: ordinalInventory('transaction', TXID_A, null),
  [`/api/v1/universe/inventory/blocks/${BLOCK_HASH}`]: ordinalInventory('block', BLOCK_HASH, { cursor: null, nextCursor: null, fromIndex: 0, toIndex: 3104, totalItems: 3104 }),
  [`/api/v1/universe/inventory/addresses/${ADDRESS}`]: ordinalInventory('address', ADDRESS, { cursor: null, nextCursor: null, fromIndex: 0, toIndex: 2, totalItems: 2 }),
  // The PQSB-SegWit lookup the transaction page makes for every mainnet tx.
  //
  // Unregistered, so it failed the capture gate. TXID_A is an ordinary P2WPKH
  // spend inside the indexed range, so the honest answer is a complete lookup
  // with no recognized spend and no funding link, which keeps the evidence
  // card hidden exactly as it is for any ordinary transaction.
  [`/api/v1/intelligence/quantum/pqsb/tx/${TXID_A}`]: {
    schemaVersion: 'universe-pqsb-segwit-tx-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    txid: TXID_A,
    rulesRevision: 'pqsb-segwit-v1',
    coverage: {
      status: 'complete',
      startHeight: 880_000,
      indexedTipHeight: 887_412,
      indexedTipHash: BLOCK_HASH,
      observedTipHeight: 887_412,
      observedTipHash: BLOCK_HASH,
      lagBlocks: 0,
      lastSyncedAt: '2026-08-29T04:00:00.000Z',
      reorgCount: 0,
      gapNote: null,
    },
    hasRecognizedSpend: false,
    hasFundingLink: false,
    spends: [],
    fundingLinks: [],
    unknownCandidatesExcluded: 0,
    methodology: {
      explorerVerified: 'P2WSH commitment, layout reconstruction, HASH160/RIPEMD160 openings, T lengths, and BIP143 ECDSA signatures.',
      espressoAttribution: 'Security-level estimates are attributed to Espresso Systems research.',
      exclusions: 'Unknown layouts, ordinary P2WSH, and Legacy PQSB are excluded from recognized counts.',
      references: [],
    },
  },
};

/** Address with history, and its transactions. */
/**
 * The address page, and every sub-route it asks for.
 *
 * Only the summary used to be pinned. The harness falls back to a prefix match,
 * so `/api/address/<addr>/txs` matched the summary's key and was answered with
 * the summary object. The page called forEach on it, threw, and rendered its
 * error state in every screenshot the matrix has ever taken, which is how one
 * of the thirteen reviewed routes was never actually reviewed. Each sub-route
 * is pinned explicitly now, and each returns the shape its caller expects.
 */
export const REPRESENTATIVE_LEGACY_ADDRESS = '1PuJjnF476W3zXfVYmJfGnouzFDAXakkL4';

export const addressFixtures = {
  [`/api/address/${ADDRESS}`]: {
    address: ADDRESS,
    chain_stats: { funded_txo_count: 42, funded_txo_sum: 184_002_881, spent_txo_count: 38, spent_txo_sum: 171_004_002, tx_count: 51 },
    mempool_stats: { funded_txo_count: 1, funded_txo_sum: 220_000, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 },
  },
  [`/api/address/${ADDRESS}/txs`]: [buildTransaction()],
  [`/api/address/${ADDRESS}/txs/chain`]: [buildTransaction()],
  [`/api/address/${ADDRESS}/txs/mempool`]: [],
  [`/api/address/${ADDRESS}/txs/summary`]: [
    { txid: TXID_A, height: 887_412, time: 1_772_100_000, value: 1_500_000 },
    { txid: TXID_B, height: 887_411, time: 1_772_099_400, value: -220_000 },
  ],
  [`/api/address/${ADDRESS}/utxo`]: [
    { txid: TXID_A, vout: 0, value: 1_500_000, status: { confirmed: true, block_height: 887_412, block_hash: BLOCK_HASH, block_time: 1_772_100_000 } },
    { txid: TXID_B, vout: 1, value: 220_000, status: { confirmed: false } },
  ],

  // Representative legacy address (1PuJjnF476W3zXfVYmJfGnouzFDAXakkL4)
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}`]: {
    address: REPRESENTATIVE_LEGACY_ADDRESS,
    chain_stats: { funded_txo_count: 12, funded_txo_sum: 50_000_000, spent_txo_count: 10, spent_txo_sum: 45_000_000, tx_count: 15 },
    mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 },
  },
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}/txs`]: [buildTransaction()],
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}/txs/chain`]: [buildTransaction()],
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}/txs/mempool`]: [],
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}/txs/summary`]: [
    { txid: TXID_A, height: 887_412, time: 1_772_100_000, value: 5_000_000 },
  ],
  [`/api/address/${REPRESENTATIVE_LEGACY_ADDRESS}/utxo`]: [
    { txid: TXID_A, vout: 0, value: 5_000_000, status: { confirmed: true, block_height: 887_412, block_hash: BLOCK_HASH, block_time: 1_772_100_000 } },
  ],
};

/**
 * States the matrix has to prove beyond the populated one. Each entry maps a
 * URL pattern to a response, so a run can assert that the interface says
 * something true when the answer is missing rather than showing a confident
 * zero.
 */
/**
 * The contents of the sample block, in the shape the Lens draws from.
 *
 * This was an empty array, so the block detail page rendered the product's
 * signature view as a blank rectangle in every screenshot and the one thing
 * worth reviewing there went unreviewed. Sized and spread like a real block:
 * a long tail of small transactions, a few large ones, and a spread of fee
 * rates so the colour scale is actually exercised.
 */
/**
 * One page of a block's transactions.
 *
 * This returned a single transaction for a block that declares three thousand
 * of them, so the list component asked for the page, got less than a page
 * back, and sat in its skeleton waiting for the rest. A screenshot cannot tell
 * that apart from a slow request, which is why it survived every review.
 *
 * A full page, with distinct ids so the rows are not all the same transaction.
 */
function buildBlockPage() {
  const base = buildTransaction();
  return Array.from({ length: 25 }, (_, i) => ({
    ...base,
    txid: (i + 1).toString(16).padStart(4, '0').repeat(16).slice(0, 64),
  }));
}

function buildBlockSummary() {
  const txs = [];
  for (let i = 0; i < 1800; i++) {
    const big = i % 89 === 0;
    const vsize = big ? 2400 + (i % 13) * 380 : 141 + (i % 19) * 22;
    const rate = 1 + ((i * 11) % 58) + (big ? 9 : 0);
    txs.push({
      txid: i.toString(16).padStart(8, '0').repeat(8).slice(0, 64),
      fee: Math.round(rate * vsize),
      vsize,
      value: 40_000 + (i % 61) * 85_000,
      rate,
      flags: i % 11 === 0 ? 2 : 0,
      time: 1_772_099_000 - (i % 800),
    });
  }
  return txs;
}

export const stateOverrides = {
  // Every Universe authority call fails. The interface must say it could not
  // reach the authority, and must not report "0 protocols" as if that were an
  // answer.
  'authority-down': {
    '/api/v1/universe/protocols': { status: 502 },
    '/api/v1/universe/sources': { status: 502 },
    '/api/v1/universe/pulse': { status: 502 },
  },

  // The registry answers, but with nothing in it.
  'authority-empty': {
    '/api/v1/universe/protocols': { body: { registryVersion: '2026.08.1', protocols: [] } },
  },

  // Core chain data is unavailable.
  'chain-down': {
    '/api/v1/fees/recommended': { status: 502 },
    '/api/v1/blocks': { status: 502 },
    '/api/v1/difficulty-adjustment': { status: 502 },
  },

  // The node this explorer reads is still catching up. Nothing here is wrong,
  // but a large part of the chain is not available yet and the interface has to
  // say so rather than presenting a months-old tip as the present. This state
  // carries no REST override: it is expressed through the socket, in
  // socketState() in capture.mjs, because that is where backendInfo arrives.
  'catching-up': {},

  // Requests never resolve, so every surface stays in its loading state.
  loading: { '**': { hang: true } },

  // The address resolves, its transactions do not.
  //
  // The address page has two independent waits, and the blanket `loading`
  // fixture above can only ever photograph the first: with every request held
  // open the page never gets past `isLoadingAddress`, so the branch that waits
  // for the transaction list, the one a reader actually meets on a slow page
  // or when they ask for more, was never on screen for any check to see. This
  // fixture answers the summary and holds only the transaction request, which
  // is the state pagination and "load more" leave behind.
  //
  // The harness falls back to a prefix match, so this reaches the whole
  // `/txs` subtree. That is the intent: every route that feeds the transaction
  // list waits, and nothing else does.
  'address-txs-loading': {
    [`/api/address/${ADDRESS}/txs`]: { hang: true },
  },

  // An address that has never been used.
  'address-empty': {
    [`/api/address/${ADDRESS}`]: {
      body: {
        address: ADDRESS,
        chain_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 },
        mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 },
      },
    },
    [`/api/address/${ADDRESS}/txs`]: { body: [] },
  },
};

export const sampleIds = { TXID_A, TXID_B, TXID_C, ADDRESS, BLOCK_HASH };

/**
 * Network hashrate and difficulty over time, in the shape the mining charts
 * expect: a hashrate point per day and a difficulty point per retarget.
 *
 * The numbers are the right order of magnitude for the network, so the axis
 * formats into EH/s rather than collapsing to zero the way the mempool series
 * used to.
 */
function buildHashrateSeries() {
  const now = Math.floor(Date.now() / 1000);
  const hashrates = [];
  const difficulty = [];
  for (let day = 90; day >= 0; day--) {
    const drift = Math.sin(day / 11) * 0.06 + Math.cos(day / 5) * 0.02;
    hashrates.push({
      timestamp: now - day * 86_400,
      avgHashrate: Math.round(812_004_881_002_991_000_000 * (1 + drift)),
    });
    if (day % 14 === 0) {
      difficulty.push({
        timestamp: now - day * 86_400,
        time: now - day * 86_400,
        difficulty: Math.round(110_568_428_300_952 * (1 + drift / 3)),
        height: 964_000 - day * 144,
        adjustment: Number((drift * 12).toFixed(2)),
      });
    }
  }
  return {
    hashrates,
    difficulty,
    currentHashrate: hashrates[hashrates.length - 1].avgHashrate,
    currentDifficulty: difficulty[difficulty.length - 1].difficulty,
  };
}

/** Retarget history, newest first, as the difficulty chart reads it. */
function buildDifficultyAdjustments() {
  const now = Math.floor(Date.now() / 1000);
  return Array.from({ length: 26 }, (_, i) => [
    now - i * 14 * 86_400,
    964_000 - i * 2016,
    110_568_428_300_952 * (1 - i * 0.004),
    Number((1 + Math.sin(i / 3) * 0.03).toFixed(4)),
  ]);
}

function buildMempoolStats() {
  const now = Math.floor(Date.now() / 1000);
  const points = [];
  for (let i = 120; i >= 0; i--) {
    const drift = Math.sin(i / 9) * 40 + Math.cos(i / 4) * 12;
    points.push({
      added: now - i * 60,
      count: Math.round(28_000 + drift * 120),
      vbytes_per_second: Math.round(1_600 + drift * 6),
      total_fee: Math.round(88_000_000 + drift * 200_000),
      mempool_byte_weight: Math.round(112_000_000 + drift * 400_000),
      // One band per fee level, in vBytes, summing to roughly the
      // mempool_byte_weight above.
      //
      // These used to be single-digit thousands of vBytes in total, which is
      // four orders of magnitude below a real mempool. Two things followed from
      // that, and both of them defeated the point of the fixture: every y axis
      // label rounded to "0 MvB", and the bands were too small to resolve, so
      // the most colour-dense surface in the product rendered as one flat area
      // and its palette was never actually reviewed.
      //
      // The shape is unchanged. Only the scale is real now: a fat low-fee tail
      // thinning out towards the high-fee bands, which is what a mempool
      // between blocks actually looks like.
      vsizes: Array.from({ length: 38 }, (_, band) =>
        Math.round(Math.max(0, 900 - band * 22 + drift) * 6_000)),
    });
  }
  return points;
}

/**
 * One transaction, in the shape the detail page expects.
 *
 * Two inputs and two outputs so the flow has a real payment and a real change
 * output rather than a single-line stub, and a fee that is genuinely the
 * difference between the two sides.
 */
function buildTransaction() {
  const vin = [
    { txid: TXID_B, vout: 0, is_coinbase: false, scriptsig: '', scriptsig_asm: '', sequence: 4_294_967_293,
      prevout: { scriptpubkey: '0014a1b2', scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 a1b2', scriptpubkey_type: 'v0_p2wpkh', scriptpubkey_address: ADDRESS, value: 1_200_000 },
      witness: ['3045', '02a1'], inner_redeemscript_asm: '', inner_witnessscript_asm: '', is_pegin: false },
    { txid: TXID_C, vout: 1, is_coinbase: false, scriptsig: '', scriptsig_asm: '', sequence: 4_294_967_293,
      prevout: { scriptpubkey: '0014c3d4', scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 c3d4', scriptpubkey_type: 'v0_p2wpkh', scriptpubkey_address: 'bc1q9d4ywgfnd8h43da5tpcxcn6ajv590cg6d3tg6axemvljvt2k76zs50tv4q', value: 700_004 },
      witness: ['3044', '02b2'], inner_redeemscript_asm: '', inner_witnessscript_asm: '', is_pegin: false },
  ];
  const vout = [
    { scriptpubkey: '0014e5f6', scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 e5f6', scriptpubkey_type: 'v0_p2wpkh', scriptpubkey_address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', value: 1_500_000 },
    { scriptpubkey: '0014a1b2', scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 a1b2', scriptpubkey_type: 'v0_p2wpkh', scriptpubkey_address: ADDRESS, value: 395_884 },
  ];
  const inSum = vin.reduce((t, i) => t + i.prevout.value, 0);
  const outSum = vout.reduce((t, o) => t + o.value, 0);
  return {
    txid: TXID_A, version: 2, locktime: 0, vin, vout,
    size: 372, weight: 837, sigops: 2, fee: inSum - outSum,
    status: { confirmed: true, block_height: 887_412, block_hash: BLOCK_HASH, block_time: 1_772_100_000 },
  };
}

/**
 * One protocol row of a block asset summary. `operations` lists the protocol's
 * events in the block, so its counts match the event page.
 */
export function blockProtocol(protocolId, displayName, family, authorityId, operations) {
  return {
    protocolId,
    displayName,
    family,
    releaseStatus: 'VERIFIED READ ONLY',
    state: 'read',
    reason: null,
    authorityId,
    negativeCompleteness: true,
    transactionCountAtomic: operations.length > 0 ? '1' : '0',
    eventCountAtomic: String(operations.length),
    checkpoint: null,
  };
}

/** One row of a block's asset event page. */
export function blockEvent(chain, protocolId, kind, operation, txid, txIndex, asset, quantityAtomic, inputOutpoints, outputOutpoints, outputAddress, inputAddress, authorityId) {
  const position = kind === 'output-position' ? `position:${outputOutpoints[0]}` : operation;
  return {
    eventId: `${chain}:mainnet:${protocolId}:${txid}:${txIndex}:${position}`,
    kind,
    txid,
    txIndex,
    protocolId,
    operation,
    asset,
    quantityAtomic,
    inputOutpoints,
    outputOutpoints,
    outputAddress,
    inputAddress,
    verification: 'verified',
    evidence: { authorityId, protocolId, coverage: 'complete' },
  };
}

/**
 * The summary (universe-block-asset-activity-v1) and the first event page
 * (universe-block-asset-events-v1) for one block, with every count derived
 * from the events so the two can never disagree.
 */
export function blockAssetActivity({ chain, hash, height, transactions, protocols, events }) {
  const actions = events.filter((event) => event.kind === 'action');
  const positions = events.filter((event) => event.kind === 'output-position');
  const assets = new Set(events.filter((event) => event.asset).map((event) => `${event.asset.protocolId}:${event.asset.assetId}`));
  const creations = actions.filter((event) => ['inscribe', 'mint', 'etch', 'deploy'].includes(event.operation)).length;
  const burns = actions.filter((event) => event.operation === 'burn').length;
  const transfers = actions.filter((event) => event.operation === 'transfer').length;
  const completeness = protocols.every((row) => row.state === 'read') ? 'complete' : 'partial';
  const block = { heightAtomic: height, hash };
  return {
    [`/api/v1/universe/blocks/${hash}/assets`]: {
      schemaVersion: 'universe-block-asset-activity-v1',
      chain,
      network: 'mainnet',
      block: { ...block, onMainChain: true },
      generatedAt: '2026-08-29T04:05:00.000Z',
      completeness,
      progress: { processedTransactionsAtomic: transactions, totalTransactionsAtomic: transactions },
      counts: {
        transactionsAtomic: transactions,
        assetBearingTransactionsAtomic: String(new Set(events.map((event) => event.txid)).size),
        distinctAssetsAtomic: String(assets.size),
        transfersAtomic: String(transfers),
        creationsAtomic: String(creations),
        burnsAtomic: String(burns),
        otherOperationsAtomic: String(actions.length - transfers - creations - burns),
        outputPositionsAtomic: String(positions.length),
        protocolsWithActivityAtomic: String(new Set(events.map((event) => event.protocolId)).size),
      },
      protocols,
      outOfCoverageOutputsAtomic: '0',
      unresolvedOutputsAtomic: '0',
      privacy: null,
      retryAfterSeconds: null,
    },
    [`/api/v1/universe/blocks/${hash}/assets/events`]: {
      schemaVersion: 'universe-block-asset-events-v1',
      chain,
      network: 'mainnet',
      block,
      completeness,
      totalAtomic: String(events.length),
      items: events,
      nextCursor: null,
    },
  };
}

/**
 * A complete universe-asset-inventory-v1 read over the ordinal roster that
 * found nothing, in the wire shape the asset-inventory test builders produce.
 */
export function ordinalInventory(kind, key, page) {
  const checkpoint = { sourceId: 'ord', heightAtomic: '887412', blockHash: BLOCK_HASH, generation: null };
  const roster = ['ordinals', 'rare_sats', 'names', 'bitmap', 'brc20', 'tap', 'dmt', 'unat', 'dust20', 'block20'];
  return {
    schemaVersion: 'universe-asset-inventory-v1',
    scope: {
      kind,
      chain: 'bitcoin',
      network: 'mainnet',
      key,
      heightAtomic: '887412',
      blockHash: kind === 'transaction' ? null : BLOCK_HASH,
      confirmed: kind === 'address' ? null : true,
    },
    assets: [],
    groups: [],
    placements: [],
    events: [],
    balances: [],
    checkpoints: [checkpoint],
    generatedAt: '2026-08-29T04:00:00.000Z',
    coverage: roster.map((protocolId) => ({
      protocolId,
      sourceId: protocolId === 'ordinals' || protocolId === 'rare_sats' ? 'ord' : `index-${protocolId}`,
      state: 'complete',
      reasons: [],
      checkpoint,
      ruleset: null,
    })),
    page,
    complete: true,
  };
}
