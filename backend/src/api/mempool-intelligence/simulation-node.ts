import bitcoinClient from '../bitcoin/bitcoin-client';
import bitcoinApi from '../bitcoin/bitcoin-api-factory';
import { SimulationNode, simulationBridge, simulationBridgeFrom } from './simulation-bridge';
export type { SimulationNode } from './simulation-bridge';

const ordinaryNode: SimulationNode = {
  decode: rawTx => bitcoinClient.decodeRawTransaction(rawTx),
  testAccept: rawTxs => bitcoinApi.$testMempoolAccept(rawTxs),
};

/** The bridge where it is set, and the ordinary client where it is not. */
export function simulationNodeFrom(env: NodeJS.ProcessEnv): SimulationNode {
  return simulationBridgeFrom(env) ?? ordinaryNode;
}

export function simulationNode(): SimulationNode {
  return simulationBridge() ?? ordinaryNode;
}
