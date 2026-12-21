import express from 'express';
import { DataStudioRoutes } from './data-studio.routes';
import { MCP_TOOLS, isSourceTrulyReady } from './data-studio.service';

describe('Explorer read-only MCP tools (search, coverage, receipt compare)', () => {
  const service: any = {
    $getCatalog: jest.fn(async () => ({
      datasets: [],
      mcpTools: [],
      source: {
        network: 'mainnet',
        genesis: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
        tipHash: '0'.repeat(64),
        tipHeight: 980925,
        observedAt: '2026-12-20T12:45:00.000Z',
      },
      unavailable: [],
    })),
    $executeQuery: jest.fn(async () => ({ snapshotId: 'snap', rows: [] })),
  };

  let server: any;
  let base: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    new DataStudioRoutes(service).initRoutes(app);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', r));
    base = 'http://127.0.0.1:' + (server.address() as any).port + '/api/v1/data/mcp/rpc';
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  const rpc = async (body: unknown) => {
    const res = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };

  it('lists all read-only MCP tools with readOnlyHint=true and destructiveHint=false', async () => {
    const { status, json } = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(status).toBe(200);
    const names = json.result.tools.map((t: any) => t.name);
    expect(names).toEqual(MCP_TOOLS.map((t) => t.name));
    expect(names).toContain('explorer_search');
    expect(names).toContain('explorer_coverage');
    expect(names).toContain('explorer_receipt_compare');
    for (const tool of json.result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
    }
  });

  it('classifies outpoints, alkanes, genesis height, and rejects arbitrary URLs or secrets', async () => {
    const outRes = await rpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'explorer_search',
        arguments: { query: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799:0' },
      },
    });
    const outBody = JSON.parse(outRes.json.result.content[0].text);
    expect(outRes.json.result.isError).toBe(false);
    expect(outBody.kind).toBe('outpoint');
    expect(outBody.apiPath).toContain('/outpoints/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799/0/verdict');

    const alkaneRes = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'explorer_search', arguments: { query: '2:0' } },
    });
    expect(JSON.parse(alkaneRes.json.result.content[0].text).kind).toBe('alkane-id');

    const urlRes = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'explorer_search', arguments: { query: 'https://evil.example/ssrf' } },
    });
    expect(urlRes.json.result.isError).toBe(true);
    expect(urlRes.json.result.content[0].text).toContain('Arbitrary URL');

    const secretRes = await rpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'explorer_search', arguments: { query: 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi' } },
    });
    expect(secretRes.json.result.isError).toBe(true);
  });

  it('returns coverage provenance and compares receipt revisions while rejecting cross-network or secret inputs', async () => {
    const covRes = await rpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'explorer_coverage', arguments: { chain: 'bitcoin' } },
    });
    const cov = JSON.parse(covRes.json.result.content[0].text);
    expect(cov.schemaVersion).toBe('universe-mcp-coverage-v1');
    expect(cov.authorityReadinessPolicy).toEqual({
      requiresBothReadyFlagAndReadyStatus: true,
      rejectsStaleWithReadyTrue: true,
    });
    expect(isSourceTrulyReady({ ready: true, status: 'ready' })).toBe(true);
    expect(isSourceTrulyReady({ ready: true, status: 'stale' })).toBe(false);
    expect(isSourceTrulyReady({ ready: false, status: 'ready' })).toBe(false);
    expect(cov.limits.signingAllowed).toBe(false);
    expect(cov.limits.rawRpcAllowed).toBe(false);

    const prev = {
      chain: 'bitcoin',
      network: 'mainnet',
      txid: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799',
      inclusion: { blockHash: 'a'.repeat(64), confirmationsAtomic: '1' },
      outputs: [{ vout: 0, verdict: 'UNVERIFIED_LAG_GAP', valueSatsAtomic: '9678' }],
      unresolvedAuthorities: [{ authorityId: 'ord' }],
    };
    const curr = {
      ...prev,
      inclusion: { blockHash: 'b'.repeat(64), confirmationsAtomic: '2' },
      outputs: [{ vout: 0, verdict: 'HOLD_CONFIRMED_ASSET', valueSatsAtomic: '9678' }],
      unresolvedAuthorities: [],
    };
    const cmpRes = await rpc({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'explorer_receipt_compare', arguments: { previous: prev, current: curr } },
    });
    const cmp = JSON.parse(cmpRes.json.result.content[0].text);
    expect(cmp.reorgDetected).toBe(true);
    expect(cmp.changed).toBe(true);
    expect(cmp.evidenceDeltas.length).toBeGreaterThanOrEqual(3);

    const xnetRes = await rpc({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'explorer_receipt_compare', arguments: { previous: prev, current: { ...curr, network: 'signet' } } },
    });
    expect(xnetRes.json.result.isError).toBe(true);

    const psbtRes = await rpc({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'explorer_receipt_compare', arguments: { previous: { ...prev, psbt: 'cHNidP8=' }, current: curr } },
    });
    expect(psbtRes.json.result.isError).toBe(true);

    const rawRpcRes = await rpc({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'sign_transaction', arguments: {} },
    });
    expect(rawRpcRes.json.result.isError).toBe(true);
  });
});
