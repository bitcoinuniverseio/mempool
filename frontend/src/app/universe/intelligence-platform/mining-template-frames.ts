/** One moment of the next block, ready to draw. */
export interface BlockFrame {
  readonly id: string;
  readonly height: number;
  readonly fees: number;
  readonly txs: number;
  /** Share of the block that is used, 0 to 100, or null when no weight was reported. */
  readonly full: number | null;
  readonly seen: string;
  /** Bar height in percent of the tallest bar, never too small to see. */
  readonly bar: number;
}

/** A run of frames that build the same block. */
export interface BlockRun { readonly height: number; readonly count: number; }

const MAX_WEIGHT = 4_000_000;

/** Oldest first, one source only: two sources would draw a sawtooth that never happened. */
export function framesOf(templates: readonly any[], sourceId: string): BlockFrame[] {
  const own = templates.filter(t => t.source_id === sourceId)
    .sort((a, b) => Date.parse(a.observed_at_utc) - Date.parse(b.observed_at_utc));
  const top = Math.max(1, ...own.map(t => t.total_fees_sats));
  return own.map(t => {
    const weight = t.total_weight ?? t.estimated_weight ?? null;
    return {
      id: t.template_id, height: t.height, fees: t.total_fees_sats, txs: t.tx_count, seen: t.observed_at_utc,
      full: weight === null ? null : Math.min(100, Math.round(weight / MAX_WEIGHT * 100)),
      bar: Math.max(3, t.total_fees_sats / top * 100),
    };
  });
}

export function runsOf(frames: readonly BlockFrame[]): BlockRun[] {
  const runs: { height: number; count: number }[] = [];
  for (const frame of frames) {
    const last = runs[runs.length - 1];
    if (last?.height === frame.height) { last.count++; } else { runs.push({ height: frame.height, count: 1 }); }
  }
  return runs;
}
