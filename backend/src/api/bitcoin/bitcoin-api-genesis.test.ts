jest.mock('./bitcoin-api-factory', () => ({
  __esModule: true,
  default: {},
  bitcoinCoreApi: {},
}));
jest.mock('../blocks', () => ({
  __esModule: true,
  default: { getCurrentBlockHeight: () => 978925 },
}));
jest.mock('../mempool', () => ({
  __esModule: true,
  default: { getMempool: () => ({}), isInSync: () => true },
}));

import BitcoinApi from './bitcoin-api';

const GENESIS_HASH = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const GENESIS_TXID = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
const GENESIS_HEX = '01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff4d04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73ffffffff0100f2052a01000000434104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac00000000';

function makeRpcClient() {
  return {
    getRawTransaction: jest.fn().mockRejectedValue(
      Object.assign(new Error('RPC server rejected the request'), { code: -5 }),
    ),
    getBlockHash: jest.fn().mockResolvedValue(GENESIS_HASH),
    getBlock: jest.fn().mockResolvedValue({
      hash: GENESIS_HASH,
      height: 0,
      time: 1231006505,
      confirmations: 978925,
      tx: [
        {
          txid: GENESIS_TXID,
          version: 1,
          locktime: 0,
          size: 204,
          weight: 816,
          hex: GENESIS_HEX,
          vin: [
            {
              coinbase: '04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73',
              sequence: 4294967295,
            },
          ],
          vout: [
            {
              value: 50,
              n: 0,
              scriptPubKey: {
                asm: '04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f OP_CHECKSIG',
                hex: '4104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac',
                type: 'pubkey',
              },
            },
          ],
        },
      ],
    }),
  };
}

describe('BitcoinApi genesis block coinbase fallback', () => {
  it('returns the genesis coinbase transaction when RPC sanitizes Core error messages', async () => {
    const rpc = makeRpcClient();
    const api = new BitcoinApi(rpc);

    const tx = await api.$getRawTransaction(GENESIS_TXID, false, true);

    expect(tx.txid).toBe(GENESIS_TXID);
    expect(tx.status).toEqual({
      confirmed: true,
      block_height: 0,
      block_hash: GENESIS_HASH,
      block_time: 1231006505,
    });
    expect(tx.vin[0].is_coinbase).toBe(true);
    expect(tx.vout[0].value).toBe(5000000000);
    expect(rpc.getBlockHash).toHaveBeenCalledTimes(1);
    expect(rpc.getBlock).toHaveBeenCalledTimes(1);
  });

  it('returns the genesis coinbase raw hex and caches block 0 lookup', async () => {
    const rpc = makeRpcClient();
    const api = new BitcoinApi(rpc);

    const hex = await api.$getTransactionHex(GENESIS_TXID);
    const tx = await api.$getRawTransaction(GENESIS_TXID, true);

    expect(hex).toBe(GENESIS_HEX);
    expect(tx.vout[0].value).toBe(5000000000);
    expect(rpc.getBlockHash).toHaveBeenCalledTimes(1);
    expect(rpc.getBlock).toHaveBeenCalledTimes(1);
  });

  it('rethrows errors for non-genesis transactions', async () => {
    const rpc = makeRpcClient();
    const api = new BitcoinApi(rpc);

    await expect(api.$getRawTransaction('1'.repeat(64))).rejects.toThrow('RPC server rejected the request');
    await expect(api.$getTransactionHex('1'.repeat(64))).rejects.toThrow('RPC server rejected the request');
  });
});
