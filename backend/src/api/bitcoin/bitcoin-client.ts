import config from '../../config';
const bitcoin = require('../../rpc-api/index');
import { BitcoinRpcCredentials } from './bitcoin-api-abstract-factory';
import { rpcPoolLimits } from '../../rpc-api/pool-limits';
import { RpcStages, runtimeTiming } from '../../rpc-api/rpc-timing';

const limits = rpcPoolLimits(config.CORE_RPC);

const nodeRpcCredentials: BitcoinRpcCredentials = {
  host: config.CORE_RPC.HOST,
  port: config.CORE_RPC.PORT,
  user: config.CORE_RPC.USERNAME,
  pass: config.CORE_RPC.PASSWORD,
  timeout: config.CORE_RPC.TIMEOUT,
  cookie: config.CORE_RPC.COOKIE ? config.CORE_RPC.COOKIE_PATH : undefined,
};

const observe = (pool: string) => (method: string, stages: RpcStages, bytes: number, failed: boolean): void =>
  runtimeTiming.record(pool + ' ' + method, stages, bytes, failed);

// Interactive address reads must not wait behind bulk indexing batches.
// Both pools use the same owned endpoint and existing reader credentials.
export const addressBitcoinClient = new bitcoin.Client({ ...nodeRpcCredentials, maxSockets: limits.address, observe: observe('address') });
export default new bitcoin.Client({ ...nodeRpcCredentials, maxSockets: limits.bulk, keepOneForTip: true, observe: observe('bulk') });
