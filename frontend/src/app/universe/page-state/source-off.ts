/**
 * True only when the server itself says it has no source for this read.
 * A lost connection, a timeout or a broken gateway is not that: the page must
 * then offer another try instead of saying that we do not have the data.
 */
export function sourceOff(err: unknown): boolean {
  const e = err as { status?: number; error?: { stage?: unknown } } | null | undefined;
  return e?.status === 503 && typeof e.error?.stage === 'string' && e.error.stage.startsWith('unavailable-');
}
