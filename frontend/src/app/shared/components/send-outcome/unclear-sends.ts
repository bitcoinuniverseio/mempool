/**
 * Payments that went out and got no clear answer, so they are never sent twice.
 *
 * A payment is written down before it is sent and struck out only by a clear
 * answer. Reloading the page, or opening a wallet link again, therefore cannot
 * repeat it. Kept for this tab only, and only as a short fingerprint: enough to
 * recognise the same payment, not to learn anything about it.
 */
const KEY = 'universe-unclear-sends';
const MOST = 200;
let seen: Set<string> | null = null;

function all(): Set<string> {
  if (!seen) {
    seen = new Set();
    try { for (const mark of JSON.parse(sessionStorage.getItem(KEY) ?? '[]')) { seen.add(String(mark)); } } catch { /* Private windows may refuse storage. */ }
  }
  return seen;
}
function save(): void { try { sessionStorage.setItem(KEY, JSON.stringify([...all()].slice(-MOST))); } catch { /* The list in memory still holds. */ } }

function fingerprint(network: string, hex: string): string {
  const text = `${network}:${hex.trim().toLowerCase()}`;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Call right before sending. */
export function markSending(network: string, hexes: readonly string[]): void {
  for (const hex of hexes) { all().add(fingerprint(network, hex)); }
  save();
}
/** Call once the answer is clear, whatever it was. */
export function settleSending(network: string, hexes: readonly string[]): void {
  for (const hex of hexes) { all().delete(fingerprint(network, hex)); }
  save();
}
/** Whether every one of these was sent before without a clear answer. */
export function isUnclear(network: string, hexes: readonly string[]): boolean {
  return hexes.length > 0 && hexes.every(hex => all().has(fingerprint(network, hex)));
}
/** What a fresh page load would know. For tests. */
export function forgetMemory(): void { seen = null; }
