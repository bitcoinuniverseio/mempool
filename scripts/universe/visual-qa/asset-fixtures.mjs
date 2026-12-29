/**
 * The sat fixture is the first sat of block 840000 (the fourth halving), so
 * every field below follows from Ord's rules for that sat: number
 * 1968750000000000, epoch 4, cycle 0, offset 0, rarity epic (first sat of an
 * epoch that is not also a cycle start). fixture-contract.test.mjs recomputes
 * the tuple; change it only as a whole.
 */
// Fixtures for the Universe asset pages and the page that remembers them.
//
// The outpoint page, the three asset lookups, and the local-state page are
// Universe-authored routes the matrix never looked at either. They answer the
// overlay's asset endpoints rather than the base chain API, which is why they
// live here and not in fixtures.mjs.

import { chainSampleIds } from './chain-fixtures.mjs';

const INSCRIPTION_TXID =
  '8d2f6b0e4a8c2f6b0d4a8c2e6f0b4d8a2c6e0f4b8d2a6c0e4f8b2d6a0c4e8f2b';
const INSCRIPTION_ID = `${INSCRIPTION_TXID}i0`;
const RUNE_NAME = 'UNIVERSE';
const SAT_NUMBER = '1968750000000000';
const OUTPOINT_TXID =
  '2c6e0f4b8d2a6c0e4f8b2d6a0c4e8f2b6d0a4c8e2f6b0d4a8c2e6f0b4d8a2c6e';
const OWNER = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

/** The evidence block every asset lookup carries. */
const CHECKPOINT = {
  chain: 'bitcoin',
  network: 'mainnet',
  heightAtomic: '887412',
  blockHash:
    '00000000000000000002a7c4c1e8b7d3f9a5c2e6b0d4f8a1c5e9b3d7f1a5c9e3',
  reorgEpoch: '0',
  observedAt: '2026-08-29T04:00:00.000Z',
};

/**
 * The reveal transaction for INSCRIPTION_ID, in the esplora shape /api/tx
 * returns.
 *
 * The inscription page reads it to decode the envelope itself, so the witness
 * carries a real ord envelope: an `image/svg+xml` body of exactly the 4182
 * bytes the lookup above reports, split into 520-byte pushes the way ord
 * writes it. SVG is not a raster type the page will render from chain data,
 * so the preview correctly falls back to the overlay thumbnail. The fee and
 * output value match the lookup (12400 and 10000 sats).
 */
function buildRevealTransaction() {
  const hex = (bytes) => Buffer.from(bytes).toString('hex');
  const push = (bytes) => {
    if (bytes.length < 76) {return [bytes.length, ...bytes];}
    if (bytes.length < 256) {return [0x4c, bytes.length, ...bytes];}
    return [0x4d, bytes.length & 0xff, bytes.length >> 8, ...bytes];
  };
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#f7931a"/><circle cx="32" cy="32" r="18" fill="#fff"/>';
  const close = '</svg>';
  const body = Buffer.from(open + ' '.repeat(4182 - open.length - close.length) + close);
  const internalKey = Buffer.from('6a3e9c1f5b7d2048c6e0a4f8b2d6c0e4a8f2b6d0c4e8a2f6b0d4c8e2a6f0b4d8', 'hex');
  const script = [
    ...push([...internalKey]), 0xac, 0x00, 0x63,
    ...push([...Buffer.from('ord')]), 0x01, 0x01, ...push([...Buffer.from('image/svg+xml')]), 0x00,
  ];
  for (let offset = 0; offset < body.length; offset += 520) {
    script.push(...push([...body.subarray(offset, offset + 520)]));
  }
  script.push(0x68);
  const value = 10_000;
  const fee = 12_400;
  return {
    txid: INSCRIPTION_TXID, version: 2, locktime: 0,
    vin: [{
      txid: '5b1d9f3a7c2e6048b0d4f8a2c6e0b4d8f2a6c0e4b8d2f6a0c4e8b2d6f0a4c8e2', vout: 0, is_coinbase: false,
      scriptsig: '', scriptsig_asm: '', sequence: 4_294_967_293,
      prevout: {
        scriptpubkey: '5120' + internalKey.toString('hex'),
        scriptpubkey_asm: 'OP_PUSHNUM_1 OP_PUSHBYTES_32 ' + internalKey.toString('hex'),
        scriptpubkey_type: 'v1_p2tr',
        scriptpubkey_address: 'bc1pdglfc86m05sy33hq5nut94kquj509dkscn529a4s6nyw9fhsknvqqlju7j',
        value: value + fee,
      },
      witness: ['7c'.repeat(64), hex(script), 'c0' + internalKey.toString('hex')],
      inner_redeemscript_asm: '', inner_witnessscript_asm: '', is_pegin: false,
    }],
    vout: [{
      scriptpubkey: '0014e8df018c7e326cc253faac7e46cdc51e68542c42',
      scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 e8df018c7e326cc253faac7e46cdc51e68542c42',
      scriptpubkey_type: 'v0_p2wpkh',
      scriptpubkey_address: OWNER,
      value,
    }],
    size: 4_452, weight: 4_698, sigops: 0, fee,
    status: { confirmed: true, block_height: 884_120, block_hash: '00000000000000000001c6e2a8f4b0d6c2e8a4f0b6d2c8e4a0f6b2d8c4e0a6f2', block_time: 1_772_000_000 },
  };
}

/**
 * The purchase that put INSCRIPTION_ID where it is now, at output 1. The page
 * reads it to say what the owner paid. The seller signed for one payment only,
 * the way a marketplace listing is signed, and OWNER funded the rest.
 */
function buildSaleTransaction() {
  const buyerScript = '0014e8df018c7e326cc253faac7e46cdc51e68542c42';
  const key = '6a3e9c1f5b7d2048c6e0a4f8b2d6c0e4a8f2b6d0c4e8a2f6b0d4c8e2a6f0b4d8';
  const buyer = (value) => ({ scriptpubkey: buyerScript, scriptpubkey_asm: 'OP_0 OP_PUSHBYTES_20 ' + buyerScript.slice(4), scriptpubkey_type: 'v0_p2wpkh', scriptpubkey_address: OWNER, value });
  const seller = (value) => ({ scriptpubkey: '5120' + key, scriptpubkey_asm: 'OP_PUSHNUM_1 OP_PUSHBYTES_32 ' + key, scriptpubkey_type: 'v1_p2tr', scriptpubkey_address: 'bc1pdglfc86m05sy33hq5nut94kquj509dkscn529a4s6nyw9fhsknvqqlju7j', value });
  const input = (txid, vout, prevout, witness) => ({ txid, vout, prevout, witness, is_coinbase: false, scriptsig: '', scriptsig_asm: '', sequence: 4_294_967_293, inner_redeemscript_asm: '', inner_witnessscript_asm: '', is_pegin: false });
  const buyerWitness = ['30440220' + '3a'.repeat(32) + '0220' + '4b'.repeat(32) + '01', '02' + '5c'.repeat(32)];
  const vin = [
    input('1f'.repeat(32), 0, buyer(600), buyerWitness),
    input('1f'.repeat(32), 1, buyer(600), buyerWitness),
    input(INSCRIPTION_TXID, 0, seller(10_000), ['7c'.repeat(64) + '83']),
    input('2e'.repeat(32), 0, buyer(300_000), buyerWitness),
  ];
  const vout = [buyer(1_200), buyer(10_000), seller(125_000), buyer(172_600)];
  return {
    txid: OUTPOINT_TXID, version: 2, locktime: 0, vin, vout,
    size: 780, weight: 1_920, sigops: 3, fee: 2_400,
    status: { confirmed: true, block_height: 886_950, block_hash: '00000000000000000000b4d8f2a6c0e4b8d2f6a0c4e8b2d6f0a4c8e2a6f0b4d8', block_time: 1_773_700_000 },
  };
}

export const assetFixtures = {
  // The reveal transaction the inscription page decodes its preview from.
  // Unregistered, so the request was unmatched and failed the capture gate.
  [`/api/tx/${INSCRIPTION_TXID}`]: buildRevealTransaction(),
  [`/api/tx/${OUTPOINT_TXID}`]: buildSaleTransaction(),

  '/api/v1/universe/blocks/887412/inscriptions': {
    schemaVersion: 'universe-asset-lookup-v1',
    status: 'ok',
    authorityId: 'ord',
    checkpoint: CHECKPOINT,
    value: {
      ids: [INSCRIPTION_ID],
      more: false,
    },
  },

  [`/api/v1/universe/outpoints/${OUTPOINT_TXID}/1`]: {
    outpoint: `${OUTPOINT_TXID}:1`,
    status: 'ok',
    coveredProtocolIds: ['ordinals', 'runes', 'rare_sats'],
    unknownAttachments: false,
    checkpoint: CHECKPOINT,
    positions: [
      {
        outpoint: `${OUTPOINT_TXID}:1`,
        vout: 1,
        valueSatsAtomic: '10000',
        asset: {
          protocolId: 'runes',
          assetId: '887000:12',
          displayName: 'UNIVERSE',
          ticker: 'UNI',
          assetKind: 'fungible',
        },
        quantityAtomic: '100000000000',
        ownerAddress: OWNER,
        state: 'proven',
        evidence: {
          authorityId: 'ord',
          protocolId: 'runes',
          coverage: 'complete',
          checkpoint: CHECKPOINT,
        },
      },
      {
        outpoint: `${OUTPOINT_TXID}:1`,
        vout: 1,
        valueSatsAtomic: '10000',
        asset: {
          protocolId: 'ordinals',
          assetId: INSCRIPTION_ID,
          displayName: 'Inscription 74,120,884',
          assetKind: 'inscription',
        },
        notableSats: [
          { satAtomic: SAT_NUMBER, rarity: 'epic', heightAtomic: '840000' },
        ],
        notableSatsTruncated: false,
        ownerAddress: OWNER,
        state: 'proven',
        evidence: {
          authorityId: 'ord',
          protocolId: 'ordinals',
          coverage: 'complete',
          checkpoint: CHECKPOINT,
        },
      },
    ],
  },

  [`/api/v1/universe/inscriptions/${INSCRIPTION_ID}`]: {
    schemaVersion: 'universe-asset-lookup-v1',
    status: 'ok',
    authorityId: 'ord',
    checkpoint: CHECKPOINT,
    value: {
      id: INSCRIPTION_ID,
      numberAtomic: '74120884',
      address: OWNER,
      contentType: 'image/svg+xml',
      contentLengthAtomic: '4182',
      heightAtomic: '884120',
      feeAtomic: '12400',
      valueAtomic: '10000',
      satAtomic: SAT_NUMBER,
      satpoint: `${OUTPOINT_TXID}:1:0`,
      timestampAtomic: '1772000000',
      charms: [],
      parents: [],
      childCountAtomic: '0',
      rune: null,
      metaprotocol: null,
    },
  },

  [`/api/v1/universe/runes/${RUNE_NAME}`]: {
    schemaVersion: 'universe-asset-lookup-v1',
    status: 'ok',
    authorityId: 'ord',
    checkpoint: CHECKPOINT,
    value: {
      id: '887000:12',
      spacedRune: 'UNIVERSE',
      rune: RUNE_NAME,
      symbol: 'U',
      divisibilityAtomic: '8',
      blockAtomic: '887000',
      numberAtomic: '412',
      mintsAtomic: '18422',
      burnedAtomic: '0',
      premineAtomic: '2100000000000000',
      etchingTxid: OUTPOINT_TXID,
      timestampAtomic: '1771800000',
      turbo: true,
      mintable: true,
      terms: {
        amountAtomic: '100000000000',
        capAtomic: '21000',
        heightStartAtomic: '887000',
        heightEndAtomic: '900000',
        offsetStartAtomic: null,
        offsetEndAtomic: null,
      },
      parentInscriptionId: null,
    },
  },

  [`/api/v1/universe/sats/${SAT_NUMBER}`]: {
    schemaVersion: 'universe-asset-lookup-v1',
    status: 'ok',
    authorityId: 'ord',
    checkpoint: CHECKPOINT,
    value: {
      numberAtomic: SAT_NUMBER,
      rarity: 'epic',
      name: 'xdmgbccjnt',
      decimal: '840000.0',
      degree: '0°0′1344″0‴',
      percentile: '93.75000010312505%',
      blockAtomic: '840000',
      cycleAtomic: '0',
      epochAtomic: '4',
      periodAtomic: '416',
      offsetAtomic: '0',
      timestampAtomic: '1713571767',
      satpoint: `${OUTPOINT_TXID}:1:0`,
      address: OWNER,
      inscriptions: [INSCRIPTION_ID],
    },
  },
};

/**
 * What a browser that has used the explorer remembers.
 *
 * The saved page has two quite different faces, an empty one and a populated
 * one, and only the empty one appears without this. It is seeded through
 * localStorage rather than through a request, because that is where the state
 * actually lives: nothing on this page was ever sent to a server.
 *
 * The instant is fixed rather than relative to the run, so the screenshot of
 * this page is the same every time.
 */
const SAVED_AT = Date.parse('2026-08-29T03:30:00.000Z');

export const savedStorageSeed = {
  'universe.bookmarks.v2': [
    {
      chain: 'bitcoin',
      network: 'mainnet',
      kind: 'transaction',
      value: '9f4a1c7e5b2d8036a1f4c9e7b3d5081a2c6e4f9b7d3a1c58e26f0b4d9a7c3e15',
      path: '/tx/9f4a1c7e5b2d8036a1f4c9e7b3d5081a2c6e4f9b7d3a1c58e26f0b4d9a7c3e15',
      label: 'Transaction 9f4a1c7e',
      at: SAVED_AT,
    },
    {
      chain: 'dogecoin',
      network: 'mainnet',
      kind: 'address',
      value: chainSampleIds.DOGE_ADDRESS,
      path: `/dogecoin/address/${chainSampleIds.DOGE_ADDRESS}`,
      label: `Dogecoin address ${chainSampleIds.DOGE_ADDRESS}`,
      at: SAVED_AT - 600_000,
    },
    {
      chain: 'zcash',
      network: 'mainnet',
      kind: 'transaction',
      value: chainSampleIds.ZEC_TXID,
      path: `/zcash/tx/${chainSampleIds.ZEC_TXID}`,
      label: `Zcash transaction ${chainSampleIds.ZEC_TXID}`,
      at: SAVED_AT - 1_800_000,
    },
  ],
  'universe.recent.v2': [
    {
      chain: 'dogecoin',
      network: 'mainnet',
      kind: 'block',
      value: chainSampleIds.DOGE_BLOCK,
      path: `/dogecoin/block/${chainSampleIds.DOGE_BLOCK}`,
      label: `Dogecoin block ${chainSampleIds.DOGE_BLOCK}`,
      at: SAVED_AT - 120_000,
    },
    {
      chain: 'bitcoin',
      network: 'mainnet',
      kind: 'outpoint',
      value: `${OUTPOINT_TXID}:1`,
      path: `/outpoint/${OUTPOINT_TXID}/1`,
      label: 'Output 2c6e0f4b:1',
      at: SAVED_AT - 300_000,
    },
  ],
  'universe.preferences.v2': {
    pinnedProtocols: ['runes', 'ordinals'],
    animatePulse: true,
    selectedChain: 'bitcoin',
  },
};

export const assetSampleIds = {
  INSCRIPTION_ID,
  RUNE_NAME,
  SAT_NUMBER,
  OUTPOINT_TXID,
};
