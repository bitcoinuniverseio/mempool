import { IntervalHistogram, monitorEventLoopDelay, performance } from 'perf_hooks';
import logger from '../logger';

/** Where one request to the node spent its time, in milliseconds. */
export interface RpcStages {
  /** Until a connection of its pool was free. */
  queue: number;
  /** Until the node began to answer, with the time to open a new connection. */
  answer: number;
  /** Until the answer was complete. */
  body: number;
  /** Parsing it, during which nothing else runs. */
  decode: number;
}
/** `failed` also counts cancelled calls and refusals such as "not found". */
interface Totals { calls: number; failed: number; bytes: number; sum: RpcStages; max: RpcStages }
const STAGES = ['queue', 'answer', 'body', 'decode'] as const;
const none = (): RpcStages => ({ queue: 0, answer: 0, body: 0, decode: 0 });

export const RUNTIME_WINDOW_MS = 15_000;
/** A quiet process still says how it does once a minute, to compare with. */
const QUIET_WINDOWS = 4;
const LONG_DELAY_MS = 250;
const LONG_STAGE_MS = 1_000;
const METHODS_SHOWN = 6;
const METHODS_KEPT = 64;

/**
 * Tells synchronous work in this process apart from waiting for the node.
 *
 * A held main thread makes every stage look long, also the answer of an idle node, so
 * the longest event loop delay and the processor time stand beside the stages. Names
 * methods only, never a parameter.
 */
export class RuntimeTiming {
  private methods = new Map<string, Totals>();
  private delay: IntervalHistogram | null = null;
  private timer: NodeJS.Timeout | null = null;
  private windows = 0;
  private since = 0;
  private cpu = process.cpuUsage();

  record(method: string, stages: RpcStages, bytes: number, failed: boolean): void {
    if (!this.timer) { return; }
    const name = this.methods.has(method) || this.methods.size < METHODS_KEPT ? method : 'other';
    const totals = this.methods.get(name) ?? { calls: 0, failed: 0, bytes: 0, sum: none(), max: none() };
    this.methods.set(name, totals);
    totals.calls++; totals.bytes += bytes; if (failed) { totals.failed++; }
    for (const stage of STAGES) { totals.sum[stage] += stages[stage]; totals.max[stage] = Math.max(totals.max[stage], stages[stage]); }
  }

  start(): void {
    if (this.timer) { return; }
    this.delay = monitorEventLoopDelay({ resolution: 20 }); this.delay.enable();
    this.since = performance.now(); this.cpu = process.cpuUsage(); this.windows = 0;
    this.timer = setInterval(() => this.report(), RUNTIME_WINDOW_MS); this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.delay?.disable(); this.delay = null; this.methods.clear();
  }

  private report(): void {
    const now = performance.now(), cpu = process.cpuUsage(this.cpu), longest = Math.round((this.delay?.max ?? 0) / 1e6);
    const methods = [...this.methods].map(([method, totals]) => ({ method, totals, time: STAGES.reduce((sum, stage) => sum + totals.sum[stage], 0) }));
    const remarkable = longest >= LONG_DELAY_MS || methods.some(({ totals }) => STAGES.some(stage => totals.max[stage] >= LONG_STAGE_MS));
    if (++this.windows % QUIET_WINDOWS === 0 || remarkable) {
      const round = (stages: RpcStages): number[] => STAGES.map(stage => Math.round(stages[stage]));
      logger.info('[runtime] ' + JSON.stringify({
        windowMs: Math.round(now - this.since), cpuMs: Math.round((cpu.user + cpu.system) / 1000),
        loopDelayMs: { longest, p99: Math.round((this.delay?.percentile(99) ?? 0) / 1e6) }, stages: STAGES,
        rpc: methods.sort((a, b) => b.time - a.time).slice(0, METHODS_SHOWN).map(({ method, totals }) => ({
          method, calls: totals.calls, failed: totals.failed, kB: Math.round(totals.bytes / 1000), sumMs: round(totals.sum), maxMs: round(totals.max) })),
        otherMethods: Math.max(0, methods.length - METHODS_SHOWN),
      }));
    }
    this.methods.clear(); this.delay?.reset(); this.since = now; this.cpu = process.cpuUsage();
  }
}
export const runtimeTiming = new RuntimeTiming();
