import { TestMempoolAcceptResult } from '../bitcoin/bitcoin-api.interface';
import { MempoolSourceUnavailable } from './source-unavailable';
const bitcoin = require('../../rpc-api/index');

/** The two questions a simulation asks the node. Neither can broadcast. */
export interface SimulationNode {
  decode(rawTx: string): Promise<any>;
  testAccept(rawTxs: string[]): Promise<TestMempoolAcceptResult[]>;
}

/**
 * The simulation bridge (production/indexers-1/simulation_rpc_bridge.py), for
 * the two calls the shared relay refuses, or null when neither variable is
 * set. A half or wrong setting is an unavailable source, never a quiet return
 * to the ordinary client.
 */
export function simulationBridgeFrom(env: NodeJS.ProcessEnv): SimulationNode | null {
  const origin = env.UNIVERSE_SIMULATION_RPC_ORIGIN;
  const cookie = env.UNIVERSE_SIMULATION_RPC_COOKIE_FILE;
  if (!origin && !cookie) { return null; }
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/?$/.exec(origin ?? '');
  if (!match || Number(match[1]) > 65535 || !cookie) {
    throw new MempoolSourceUnavailable('Package checks are not configured correctly; transaction validity is unknown.');
  }
  const client = new bitcoin.Client({
    host: '127.0.0.1', port: Number(match[1]), cookie,
    timeout: 15_000, maxSockets: 2, maxResponseBytes: 32 * 1024 * 1024,
  });
  return {
    decode: rawTx => client.decodeRawTransaction(rawTx),
    testAccept: rawTxs => client.testMempoolAccept(rawTxs),
  };
}

let bridge: SimulationNode | null | undefined;
export function simulationBridge(): SimulationNode | null {
  return bridge ??= simulationBridgeFrom(process.env);
}
