/**
 * Whether a node answer's confirmation count can belong to a block at `height`
 * while the tip is at `tipHeight`.
 *
 * The shared node relay keeps answers about older blocks for hours, and the
 * count inside them stays as it was. So a lower count is an older answer, not
 * a contradiction. A higher one than the tip allows is, and zero or less means
 * the block is not in the active chain. That the block is there now has to be
 * read from the hash at its height, never from this count.
 */
export function possibleConfirmations(count: unknown, height: number, tipHeight: number): boolean {
  return Number.isSafeInteger(count) && Number(count) >= 1 && Number(count) <= tipHeight - height + 1;
}
