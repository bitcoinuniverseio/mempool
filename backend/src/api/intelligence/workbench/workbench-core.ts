import bitcoinClient from '../../bitcoin/bitcoin-client';
import config from '../../../config';
import { simulationBridge } from '../../mempool-intelligence/simulation-bridge';

export interface WorkbenchCoreReader {
  call(method: string, params: unknown[]): Promise<any>;
  network: string;
}

/**
 * The shared relay refuses testmempoolaccept, so that one call goes to the
 * simulation bridge where it is set. Every other call stays on the relay.
 */
export const ownedWorkbenchCore: WorkbenchCoreReader = {
  network: config.MEMPOOL.NETWORK,
  call: async (method, params) => {
    const bridge = method === 'testmempoolaccept' && params.length === 1 ? simulationBridge() : null;
    return bridge ? bridge.testAccept(params[0] as string[]) : bitcoinClient.rpc.call(method, params);
  },
};
