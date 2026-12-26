import { createServer, type AddressInfo } from 'net';
import { freeHostPort, startOnFreePort } from '../../jest.integration.port';

const taken = (port: number): Error => Object.assign(new Error('Command failed: docker compose up'), {
  stderr: Buffer.from(`RootlessKit PortManager.AddPort(): listen tcp4 127.0.0.1:${port}: bind: address already in use`),
});

describe('the port of the integration test database', () => {
  beforeEach(() => { jest.spyOn(console, 'log').mockImplementation(() => undefined); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('finds a port that can be opened on this machine', async () => {
    const port = await freeHostPort();
    const server = createServer();
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
    expect((server.address() as AddressInfo).port).toBe(port);
    await new Promise((resolve) => server.close(resolve));
  });

  it('moves to another port when the first is taken', async () => {
    const ports = [33307, 40001];
    const start = jest.fn((port: number) => { if (port === 33307) { throw taken(port); } });
    await startOnFreePort(start, async () => ports.shift() as number);
    expect(start.mock.calls).toEqual([[33307], [40001]]);
  });

  it('reports any other failure at once', async () => {
    const start = jest.fn(() => { throw new Error('no such image'); });
    await expect(startOnFreePort(start, async () => 40001)).rejects.toThrow('no such image');
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('gives up when every port is taken', async () => {
    const start = jest.fn((port: number) => { throw taken(port); });
    await expect(startOnFreePort(start, async () => 33307, 3)).rejects.toThrow('Command failed');
    expect(start).toHaveBeenCalledTimes(3);
  });
});
