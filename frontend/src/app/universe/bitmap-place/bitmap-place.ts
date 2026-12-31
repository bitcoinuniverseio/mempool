/**
 * Addresses on Bitmap World for things this Explorer shows: a block, one
 * transaction in it, and the room a visitor came from. Only numbers and ids
 * that were checked here go into an address, never an address from a link.
 */
const BITMAP_WORLD = 'https://bitmapworld.run';
const TXID = /^[0-9a-f]{64}$/;
const INSCRIPTION_ID = /^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$/;
/** Block, series, save, room and work, as Bitmap World writes them behind `room=`. */
const ROOM = /^(0|[1-9][0-9]{0,6})\.([0-9a-f]{32})\.([1-9][0-9]{0,8})\.([0-9a-f]{32})\.([0-9a-f]{32})$/;

/** Bitcoin mainnet has no name of its own in this app. */
const isMainnet = (network: string): boolean => network === '' || network === 'mainnet';
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/**
 * The block map, on this transaction when its position is known and really
 * belongs to this block. Without one the visitor chooses the parcel there.
 */
export function bitmapPlaceUrl(network: string, height: unknown, txid?: string | null, proof?: { block_height?: unknown; pos?: unknown } | null): string | null {
  if (!isMainnet(network) || !isCount(height)) {return null;}
  const block = `${BITMAP_WORLD}/bitmap/${height}`;
  if (!txid || !TXID.test(txid) || !proof || proof.block_height !== height || !isCount(proof.pos)) {return block;}
  return `${block}?parcel=${proof.pos}&tx=${txid}`;
}

/** Back to the wall this inscription hangs on, or null when the link was not made by Bitmap World. */
export function bitmapRoomUrl(network: string, inscription: string, room: string | null): string | null {
  const at = isMainnet(network) && INSCRIPTION_ID.test(inscription) ? ROOM.exec(room ?? '') : null;
  return at && `${BITMAP_WORLD}/bitmap/${at[1]}/world?enter=1&series=${at[2]}&rev=${at[3]}&room=${at[4]}&work=${at[5]}`;
}
