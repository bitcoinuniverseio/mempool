/**
 * What to say when a check fails. The server answers 400 or 422 when it read
 * the request and refused it: that is the visitor's input, not an outage, and
 * calling it one hides the mistake they could fix.
 */
export function failureText(error: unknown, refused: string): string {
  const status = (error as { status?: number } | null)?.status;
  return status === 400 || status === 422 ? refused : $localize`:@@mempool.common.off:Not available right now.`;
}
