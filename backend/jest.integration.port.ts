import { createServer } from 'net';

/** A port nothing on this machine is using right now. */
export function freeHostPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => typeof address === 'object' && address
        ? resolve(address.port)
        : reject(new Error('Could not find a free port for the test database')));
    });
  });
}

const PORT_TAKEN = /address already in use|port is already allocated/i;

/**
 * Starts the test database on a port that is free on this machine.
 *
 * Docker is not asked to choose. Rootless Docker picks from inside its own
 * network, cannot see what the machine already listens on, and fails when it
 * picks one of those ports. Another process can still take the port between
 * the check and the start, so that one failure is tried again on a new port.
 * Every other failure is reported at once.
 */
export async function startOnFreePort(
  start: (port: number) => void,
  findPort: () => Promise<number> = freeHostPort,
  attempts = 5,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const port = await findPort();
    try {
      return start(port);
    } catch (error) {
      const { message, stderr } = error as { message?: string; stderr?: unknown };
      if (attempt >= attempts || !PORT_TAKEN.test(`${message ?? ''}\n${stderr ?? ''}`)) {
        throw error;
      }
      console.log(`Port ${port} was taken before the test database could use it. Trying another.`);
    }
  }
}
