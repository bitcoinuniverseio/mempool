jest.mock('../mempool-blocks', () => ({ __esModule: true, default: {} }));
jest.mock('../websocket-handler', () => ({ __esModule: true, default: {} }));
import express from 'express';
import bitcoinRoutes from './bitcoin.routes';
import bitcoinApi from './bitcoin-api-factory';
import BitcoinApi from './bitcoin-api';

describe('Singular & plural outspend routes + bounded large-tx prevout hydration (§14)', () => {
  const CONTROL_TX = '9638d7d04d4f74f219168327273616ee40cd17538edac1fb6dbcfe33b11699e4';
  const SPENDER_4 = '45abf0b8bc49887ebe55e3efee6419921275195545af5dab4a6b7f608c7f2ce4';
  const SPENDER_5 = '7818ceff17e58fe6a6b6f534c826dd159ec6f841f8c034f2fbc8ee927eda58c7';

  let server: any;
  let base: string;
  let spyOutspends: jest.SpyInstance;

  beforeAll(async () => {
    const app = express();
    bitcoinRoutes.initRoutes(app);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', r));
    base = 'http://127.0.0.1:' + (server.address() as any).port + '/api/v1';
  });

  afterEach(() => {
    spyOutspends?.mockRestore();
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('serves singular /tx/:txId/outspend/:vout JSON in exact parity with plural /outspends (§14 fixtures)', async () => {
    const fixture = [
      { spent: false },
      { spent: false },
      { spent: false },
      { spent: false },
      { spent: true, txid: SPENDER_4, vin: 0, status: { confirmed: true, block_height: 943953, block_hash: '0'.repeat(64) } },
      { spent: true, txid: SPENDER_5, vin: 47, status: { confirmed: true, block_height: 951941, block_hash: '0'.repeat(63) + '1' } },
    ];
    spyOutspends = jest.spyOn(bitcoinApi, '$getOutspends').mockResolvedValue(fixture as any);

    const pluralRes = await fetch(`${base}/tx/${CONTROL_TX}/outspends`);
    expect(pluralRes.status).toBe(200);
    expect(await pluralRes.json()).toEqual(fixture);

    const v0 = await fetch(`${base}/tx/${CONTROL_TX}/outspend/0`);
    expect(v0.status).toBe(200);
    expect(v0.headers.get('content-type')).toContain('application/json');
    expect(await v0.json()).toEqual({ spent: false });

    const v4 = await fetch(`${base}/tx/${CONTROL_TX}/outspend/4`);
    expect(v4.status).toBe(200);
    expect(await v4.json()).toMatchObject({ spent: true, txid: SPENDER_4, vin: 0 });

    const v5 = await fetch(`${base}/tx/${CONTROL_TX}/outspend/5`);
    expect(v5.status).toBe(200);
    expect(await v5.json()).toMatchObject({ spent: true, txid: SPENDER_5, vin: 47 });

    // Out-of-bounds returns clean JSON 404 (never HTML 404)
    const oob = await fetch(`${base}/tx/${CONTROL_TX}/outspend/6`);
    expect(oob.status).toBe(404);
    expect(oob.headers.get('content-type')).toContain('application/json');
    expect(await oob.json()).toMatchObject({ error: expect.stringMatching(/out of bounds/i) });
  });

  it('rejects invalid txid/vout with JSON 400 and malformed upstream entries with JSON 503', async () => {
    const badTx = await fetch(`${base}/tx/not-a-txid/outspend/0`);
    expect(badTx.status).toBe(400);
    expect(badTx.headers.get('content-type')).toContain('application/json');

    const badVout = await fetch(`${base}/tx/${CONTROL_TX}/outspend/-1`);
    expect(badVout.status).toBe(400);
    expect(badVout.headers.get('content-type')).toContain('application/json');

    spyOutspends = jest.spyOn(bitcoinApi, '$getOutspends').mockResolvedValue([{ spent: 'nope' }] as any);
    const badEntry = await fetch(`${base}/tx/${CONTROL_TX}/outspend/0`);
    expect(badEntry.status).toBe(503);
    expect(badEntry.headers.get('content-type')).toContain('application/json');

    const badPlural = await fetch(`${base}/tx/${CONTROL_TX}/outspends`);
    expect(badPlural.status).toBe(503);
    expect(badPlural.headers.get('content-type')).toContain('application/json');
  });

  it('deduplicates parent txids and bounds concurrency on 500-input prevout hydration', async () => {
    let active = 0;
    let maxActive = 0;
    const fetched = new Map<string, number>();

    class TestBitcoinApi extends BitcoinApi {
      constructor() {
        super({} as any);
      }
      override async $getRawTransaction(txId: string): Promise<any> {
        active += 1;
        maxActive = Math.max(maxActive, active);
        fetched.set(txId, (fetched.get(txId) ?? 0) + 1);
        await new Promise((r) => setTimeout(r, 2));
        active -= 1;
        return { txid: txId, vout: Array.from({ length: 10 }, () => ({ value: 1000 })) };
      }
      async runHydrate(txids: string[]) {
        return this.$fetchParentTransactionsBounded(txids, 16);
      }
    }

    // 500 inputs referencing 50 distinct parent txids (10 inputs each)
    const inputs = Array.from({ length: 500 }, (_, i) => (i % 50).toString(16).padStart(64, '0'));
    const api = new TestBitcoinApi();
    const map = await api.runHydrate(inputs);
    expect(map.size).toBe(50);
    expect(fetched.size).toBe(50);
    for (const count of fetched.values()) {
      expect(count).toBe(1);
    }
    expect(maxActive).toBeLessThanOrEqual(16);
    expect(maxActive).toBeGreaterThan(1);
  });
});
