/**
 * A one-line, local hint for what the reader is typing when nothing matches yet.
 *
 * Pure and deterministic: the text never leaves the browser to work out what it
 * is. The hint only says what the input looks like and what is still missing,
 * so the reader can finish it instead of guessing at an empty dropdown.
 */
export function searchTypingHint(text: string, latestHeight: number, hasMatches: boolean): string {
  const q = (text || '').trim();
  if (!q || hasMatches) { return ''; }

  if (/^\d+$/.test(q) && q.length <= 10) {
    const height = parseInt(q, 10);
    if (latestHeight > 0 && height > latestHeight && q.length <= 7) {
      return `Block ${height.toLocaleString('en-US')} has not been mined yet. The latest is ${latestHeight.toLocaleString('en-US')}.`;
    }
    return '';
  }

  if (/^[0-9a-f]+$/i.test(q) && q.length >= 8 && q.length < 64) {
    return `Looks like a transaction or block ID. Paste all 64 characters (${q.length} so far).`;
  }
  if (/^[0-9a-f]+$/i.test(q) && q.length > 64) {
    return `A transaction or block ID has 64 characters. This one has ${q.length}.`;
  }

  if (/^(bc1|tb1|bcrt1)[02-9ac-hj-np-z]*$/i.test(q) && q.length < 42) {
    return 'Looks like a Bitcoin address. Keep typing or paste the full address.';
  }
  if (/^[13][1-9A-HJ-NP-Za-km-z]*$/.test(q) && q.length >= 4 && q.length < 26) {
    return 'Looks like a Bitcoin address. Keep typing or paste the full address.';
  }

  if (q.length >= 3) {
    return 'No match yet. Try a block number, a transaction ID, an address or a name like Runes.';
  }
  return '';
}
