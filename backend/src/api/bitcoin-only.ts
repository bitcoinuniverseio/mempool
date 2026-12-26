import { NextFunction, Request, Response } from 'express';
import config from '../config';

/** The first path part of every route that reads this backend's own Bitcoin chain and no other. */
const BITCOIN_READS = new Set([
  'address', 'address-prefix', 'block', 'block-height', 'blocks', 'blocks-bulk', 'chain-tips', 'cpfp',
  'difficulty-adjustment', 'fees', 'mempool', 'mining', 'replacements', 'scripthash', 'stale-tips', 'tx', 'txs',
  'validate-address',
]);

/**
 * Refuses a read that names another chain. Ignoring the parameter would
 * answer `blocks/tip/height?chain=zcash` with a Bitcoin height, and nothing in
 * the answer would show it.
 */
export function refuseOtherChains(req: Request, res: Response, next: NextFunction): void {
  const chain = req.query.chain;
  if (chain === undefined || chain === 'bitcoin' || !req.path.startsWith(config.MEMPOOL.API_URL_PREFIX)
    || !BITCOIN_READS.has(req.path.slice(config.MEMPOOL.API_URL_PREFIX.length).split('/', 1)[0])) {
    next();
    return;
  }
  res.status(400).json({
    error: 'This address answers for Bitcoin only. Leave out chain, or use the address of the chain you want.',
    code: 'chain-not-served-here',
  });
}
