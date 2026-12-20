const CHAIN_NAMES: Record<string, string> = { bitcoin: 'Bitcoin', dogecoin: 'Dogecoin', zcash: 'Zcash' };

/** Plain confirmation for pasted addresses, e.g. "Bitcoin address found" or "3 addresses found: 2 Bitcoin, 1 Zcash". */
export function foundCopy(chains: readonly string[]): string {
  if (chains.length === 0) {
    return '';
  }
  const counts = new Map<string, number>();
  for (const chain of chains) {
    counts.set(chain, (counts.get(chain) ?? 0) + 1);
  }
  const name = (chain: string): string => CHAIN_NAMES[chain] ?? chain;
  if (chains.length === 1) {
    return `${name(chains[0])} address found`;
  }
  if (counts.size === 1) {
    return `${chains.length} ${name(chains[0])} addresses found`;
  }
  const parts = Array.from(counts.entries()).map(([chain, count]) => `${count} ${name(chain)}`);
  return `${chains.length} addresses found: ${parts.join(', ')}`;
}
