import express from 'express';
import { DataStudioRoutes } from './data-studio.routes';
import { OutputCheckService } from './output-check';

const A = 'a'.repeat(64) + ':0';
const B = 'b'.repeat(64) + ':1';
const ORIGIN = 'http://127.0.0.1:8099';
const protocols = (state: string): object[] => [
  { protocolId: 'ordinals', state, indexedHeightAtomic: '981735', lagBlocksAtomic: '0' },
  { protocolId: 'runes', state: 'answered', indexedHeightAtomic: '981735', lagBlocksAtomic: '0' },
];
const row = (outpoint: string, state = 'answered', positions: object[] = []): object => ({
  outpoint,
  positions,
  freshness: { met: state === 'answered', protocols: protocols(state) },
});
const rune = { state: 'active', quantityAtomic: '500', asset: { protocolId: 'runes', assetId: '840000:3', ticker: 'DOG', decimals: 5 } };

function answering(body: unknown, status = 200): { service: OutputCheckService; calls: any[] } {
  const calls: any[] = [];
  const request = async (url: any, init: any): Promise<Response> => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return { service: new OutputCheckService(ORIGIN, request as typeof fetch), calls };
}

describe('checking outputs for an agent', () => {
  it('gives each output a verdict and says how each index answered', async () => {
    const { service, calls } = answering({ results: [row(B, 'answered', [rune]), row(A)], freshness: { tipHeightAtomic: '981735', maxLagBlocks: 1 } });
    const result = await service.$check({ outpoints: [A, B, A], maxLagBlocks: 1, requiredProtocols: ['ordinals', 'runes'] });
    expect(calls).toEqual([{ url: `${ORIGIN}/api/v1/universe/outpoints/batch`, body: { outpoints: [A, B], maxLagBlocks: 1, requiredProtocols: ['ordinals', 'runes'] } }]);
    expect(result).toMatchObject({ chain: 'bitcoin', tipHeight: '981735', maxLagBlocks: 1 });
    expect(result.outputs.map((output) => [output.outpoint, output.verdict])).toEqual([[A, 'nothing-found'], [B, 'holds-assets']]);
    expect(result.outputs[1].assets).toEqual([{ protocolId: 'runes', assetId: '840000:3', name: 'DOG', quantityAtomic: '500', decimals: 5 }]);
    expect(result.outputs[0].protocols[0]).toEqual({ protocolId: 'ordinals', state: 'answered', indexedHeight: '981735', lagBlocks: '0' });
  });

  it.each(['incomplete', 'not-indexed', 'behind', 'unverified', 'unavailable', 'no-reader'])('never calls an output empty when an index is %s', async (state) => {
    const { service } = answering({ results: [row(A, state)] });
    expect((await service.$check({ outpoints: [A] })).outputs[0].verdict).toBe('not-fully-checked');
  });

  it('does not call an output empty without a statement about freshness, or without a row', async () => {
    const { service } = answering({ results: [{ outpoint: A, positions: [] }] });
    expect((await service.$check({ outpoints: [A, B] })).outputs.map((output) => output.verdict)).toEqual(['not-fully-checked', 'not-fully-checked']);
    const contradicting = answering({ results: [{ outpoint: A, positions: [], freshness: { met: true, protocols: protocols('behind') } }] });
    expect((await contradicting.service.$check({ outpoints: [A] })).outputs[0].verdict).toBe('not-fully-checked');
  });

  it.each([['an error', {}, 502], ['a page', '<!doctype html>', 200], ['no results', {}, 200]])('says so when the index side gives %s', async (_name, body, status) => {
    await expect(answering(body, status).service.$check({ outpoints: [A] })).rejects.toMatchObject({ code: 'output-check-unavailable', status: 503 });
  });

  it('gives up at the deadline and takes no third question at once', async () => {
    const hang = ((_url: any, init: any) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))) as typeof fetch;
    const service = new OutputCheckService(ORIGIN, hang, 30);
    const all = await Promise.allSettled([1, 2, 3].map(() => service.$check({ outpoints: [A] })));
    expect(all.map((entry) => entry.status)).toEqual(['rejected', 'rejected', 'rejected']);
    const { service: next } = answering({ results: [row(A)] });
    expect((await next.$check({ outpoints: [A] })).outputs[0].verdict).toBe('nothing-found');
  });

  it.each([
    [null], [[]], [{}], [{ outpoints: [] }], [{ outpoints: Array(51).fill(A) }], [{ outpoints: ['nope'] }], [{ outpoints: ['a'.repeat(64) + ':4294967296'] }],
    [{ outpoints: [A], maxLagBlocks: 145 }], [{ outpoints: [A], maxLagBlocks: 0.5 }], [{ outpoints: [A], requiredProtocols: [] }], [{ outpoints: [A], requiredProtocols: ['../x'] }], [{ outpoints: [A], url: 'http://x' }],
  ])('refuses wrong arguments without asking: %j', async (args) => {
    const { service, calls } = answering({ results: [] });
    await expect(service.$check(args)).rejects.toMatchObject({ code: 'invalid-output-check', status: 400 });
    expect(calls).toEqual([]);
  });

  it('is offered only where the index side is configured, over MCP', async () => {
    const list = async (outputs: OutputCheckService): Promise<any> => {
      const app = express();
      app.use(express.json());
      new DataStudioRoutes({} as any, outputs).initRoutes(app);
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const base = `http://127.0.0.1:${(server.address() as any).port}/api/v1/data/`;
      const post = async (method: string, params: object): Promise<any> =>
        (await fetch(base + 'mcp/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
      try {
        const description = await fetch(base + 'openapi.json', { redirect: 'manual' });
        return {
          names: (await post('tools/list', {})).result.tools.map((tool: any) => tool.name),
          call: (await post('tools/call', { name: 'check_outputs', arguments: { outpoints: [A] } })).result,
          description: [description.status, description.headers.get('location')],
        };
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    };
    const on = await list(answering({ results: [row(A)] }).service);
    expect(on.names).toEqual(['data_catalog', 'data_query', 'check_outputs']);
    expect(on.call.isError).toBe(false);
    expect(JSON.parse(on.call.content[0].text).outputs[0].verdict).toBe('nothing-found');
    expect(on.description).toEqual([308, '/openapi.json']);
    const off = await list(new OutputCheckService(null));
    expect(off.names).toEqual(['data_catalog', 'data_query']);
    expect(off.call.isError).toBe(true);
  });
});
