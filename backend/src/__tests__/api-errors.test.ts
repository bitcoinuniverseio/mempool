import express from 'express';
import { AddressInfo } from 'net';
import { Server } from 'http';
import { unknownRoute, unreadableBody } from '../api/api-errors';

let server: Server, origin: string;
beforeAll(async () => {
  const app = express(); app.use(express.json({ limit: 50 }));
  app.post('/api/v1/known', (req, res) => { res.json(req.body); });
  app.get('/api/v1/broken', () => { throw Object.assign(new Error('secret detail'), { status: 400 }); });
  app.use(unknownRoute); app.use(unreadableBody);
  // Stands for the framework, which would print the error to the test log.
  app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(500).send('framework'); });
  server = await new Promise<Server>(resolve => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)); });
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/`;
});
afterAll(async () => { await new Promise(resolve => server.close(resolve)); });
const post = (body: string, path = 'known'): Promise<Response> => fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

it('answers a wrong path with JSON, whatever the method, and keeps it out of caches', async () => {
  for (const response of [await fetch(origin + 'nothing'), await post('{}', 'nothing'), await fetch(origin + 'known', { method: 'DELETE' })]) {
    expect(response.status).toBe(404); expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store'); expect(await response.json()).toEqual({ error: expect.any(String) });
  }
});
it('gives plain text to a caller that cannot read JSON', async () => {
  const response = await fetch(origin + 'nothing', { headers: { accept: 'text/plain' } });
  expect(response.status).toBe(404); expect(await response.text()).toBe('There is no such address in this API');
});
it('says why a body was refused, without repeating it', async () => {
  const broken = await post('{secret'), large = await post(JSON.stringify({ a: 'secret'.repeat(20) }));
  expect([broken.status, large.status]).toEqual([400, 413]);
  for (const response of [broken, large]) {
    const text = await response.text(); expect(JSON.parse(text)).toEqual({ error: expect.any(String) }); expect(text).not.toContain('secret');
  }
});
it('leaves good requests and other errors alone', async () => {
  expect(await (await post('{"a":1}')).json()).toEqual({ a: 1 });
  expect(await (await fetch(origin + 'broken')).text()).toBe('framework');
});
