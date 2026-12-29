/**
 * Payments that went out and got no clear answer, so they are never sent twice.
 *
 * A payment is written down before it is sent and struck out only by a clear
 * answer. Reloading the page, opening a wallet link again or using a second tab
 * therefore cannot repeat it. Kept in this browser for a day, and only as a
 * short fingerprint: enough to recognise the same payment, not to learn
 * anything about it.
 */
const KEY = 'universe-unclear-sends';
const MOST = 200;
const KEEP_MS = 24 * 60 * 60 * 1000;
let memory = new Map<string, number>();
/** Set once writing fails, so an older stored list never replaces a newer one in memory. */
let unsaved = false;

/** Read afresh every time, because another tab may have just sent something. */
function all(): Map<string, number> {
  if (!unsaved) try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    // Storage that works is the truth, so what another tab has settled is settled here.
    memory = new Map((Array.isArray(stored) ? stored : []).filter(entry => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number'));
  } catch { /* Private windows may refuse storage. The list in memory still holds. */ }
  const oldest = Date.now() - KEEP_MS;
  for (const [mark, at] of memory) { if (at < oldest) { memory.delete(mark); } }
  return memory;
}
function save(): void { try { localStorage.setItem(KEY, JSON.stringify([...memory].slice(-MOST))); unsaved = false; } catch { unsaved = true; } }

function fingerprint(network: string, hex: string): string {
  const text = `${network || 'mainnet'}:${hex.trim().toLowerCase()}`; // Some pages leave mainnet unnamed.
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Call right before sending. */
export function markSending(network: string, hexes: readonly string[]): void {
  const marks = all();
  for (const hex of hexes) { marks.set(fingerprint(network, hex), Date.now()); }
  save();
}
/** Call once the answer is clear, whatever it was. */
export function settleSending(network: string, hexes: readonly string[]): void {
  const marks = all();
  for (const hex of hexes) { marks.delete(fingerprint(network, hex)); }
  save();
}
/** Whether every one of these was sent before without a clear answer. */
export function isUnclear(network: string, hexes: readonly string[]): boolean {
  if (!hexes.length) { return false; }
  const marks = all();
  return hexes.every(hex => marks.has(fingerprint(network, hex)));
}
/** What a fresh page load would know. For tests. */
export function forgetMemory(): void { memory = new Map(); unsaved = false; }
