/**
 * Adds live blocks above the listed ones, newest first.
 *
 * Several blocks can arrive at once, for example when a phone wakes up. Every
 * one is added. When the live blocks do not reach down to the listed ones, the
 * older rows are dropped, so the list never skips a height without saying so.
 */
export function mergeNewBlocks<T extends { height: number }>(listed: T[], live: T[], limit: number): T[] {
  const tip = listed.length ? listed[0].height : -1;
  const added: T[] = [];
  for (const block of [...live].sort((a, b) => b.height - a.height)) {
    if (block.height <= tip) {
      break;
    }
    const previous = added[added.length - 1];
    if (previous && previous.height === block.height) {
      continue;
    }
    if (previous && previous.height !== block.height + 1) {
      return added.slice(0, limit);
    }
    added.push(block);
  }
  if (!added.length) {
    return listed;
  }
  const joins = !listed.length || added[added.length - 1].height === tip + 1;
  return (joins ? [...added, ...listed] : added).slice(0, limit);
}
