jest.mock('../../../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'mainnet' } } }));
jest.mock('../events/intelligence-event-bus', () => ({ eventBus: {} }));
jest.mock('./template-collector.service', () => ({ templateCollectorService: {
  getSources: () => [],
  getCurrentObservationContext: () => null,
  getTemplatesForHeight: () => collected,
} }));

import templatesRoutes from './templates.routes';

const template = (n: number, txids: string[]) => ({
  template_id: `t-${n}`, tx_count: txids.length, fingerprint_hash: 'f'.repeat(64),
  txids, txids_returned_count: txids.length, txids_truncated: false,
});
let collected: ReturnType<typeof template>[] = [];

async function overview(query: Record<string, unknown>): Promise<any> {
  const handlers = new Map<string, (req: unknown, res: unknown) => Promise<void>>();
  const app = { get(path: string, handler: never) { handlers.set(path, handler); return app; } };
  templatesRoutes.initRoutes(app as never);
  let body: any;
  await handlers.get('/api/v1/intelligence/templates/overview')!({ query }, { json: (value: unknown) => { body = value; } });
  return body;
}

describe('template overview size', () => {
  beforeEach(() => {
    collected = Array.from({ length: 30 }, (_, n) => template(n, [`${n}`.padStart(64, 'a'), `${n}`.padStart(64, 'b')]));
    collected[29] = template(29, []);
  });

  it('sends every list unless asked not to, so an older page keeps working', async () => {
    for (const query of [{}, { txids: 'all' }, { txids: ['none', 'none'] }]) {
      const body = await overview(query);
      expect(body.latest_templates).toEqual(collected.slice(-24).reverse());
    }
  });

  it('leaves the lists out on request and says they were left out', async () => {
    const full = await overview({});
    const light = await overview({ txids: 'none' });
    expect({ ...light, latest_templates: [] }).toEqual({ ...full, latest_templates: [] });
    expect(light.latest_templates).toEqual(full.latest_templates.map((entry: any) => ({
      ...entry, txids: [], txids_returned_count: 0, txids_truncated: entry.tx_count > 0,
    })));
    // An empty template has nothing left out.
    expect(light.latest_templates[0]).toMatchObject({ tx_count: 0, txids_truncated: false });
    expect(light.latest_templates[1]).toMatchObject({ tx_count: 2, txids_truncated: true });
    // The collector's own copies still have their transactions.
    expect(collected[0].txids).toHaveLength(2);
  });
});
