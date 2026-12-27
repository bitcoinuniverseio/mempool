/** The start every PSBT has, as base64 or hex. Nothing else is ever sent. */
export function looksLikePsbt(text: string | null | undefined): boolean {
  const start = (text ?? '').trim();
  return start.startsWith('cHNidP') || /^70736274ff/i.test(start);
}
