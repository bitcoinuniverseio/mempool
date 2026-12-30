import { MempoolBlock } from '@interfaces/websocket.interface';

export interface LiveNextBlock { readonly height: number | null; readonly fees: number; readonly txs: number; readonly full: number; }

const MAX_VSIZE = 1_000_000;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** The block at the front of the queue, or null when the feed sent nothing that can be trusted. */
export function liveNextBlock(blocks: readonly MempoolBlock[] | null | undefined, tip: number): LiveNextBlock | null {
  const first = blocks?.[0];
  if (!first || !count(first.totalFees) || !count(first.nTx) || !Number.isFinite(first.blockVSize) || first.blockVSize < 0) { return null; }
  // More than one block waiting is drawn as a full one: the queue beyond it is not the next block.
  return { height: count(tip) && tip > 0 ? tip + 1 : null, fees: first.totalFees, txs: first.nTx, full: Math.min(100, Math.round(first.blockVSize / MAX_VSIZE * 100)) };
}
