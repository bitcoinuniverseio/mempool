import { Injectable } from '@angular/core';
import {
  ObserveSourceOptions,
  SourceEntryLike,
  SourceHealthEvaluation,
  SourceHealthTracker,
  TrustedChainTip,
} from './source-health';

/**
 * Root-scoped shared source-health ledger providing one observation clock,
 * trusted same-network chain tips, and persistent impaired-checkpoint tracking
 * across `/system-status`, `/protocols`, `/protocols/:id`, `/portfolio`, and `/receipt`.
 */
@Injectable({ providedIn: 'root' })
export class SourceHealthRegistryService {
  readonly tracker = new SourceHealthTracker();

  now(): number {
    return this.tracker.now();
  }

  setTrustedTip(tip: TrustedChainTip): void {
    this.tracker.setTrustedTip(tip);
  }

  recordChainsSnapshot(chains: readonly any[]): void {
    for (const item of chains || []) {
      const chain = typeof item?.chain === 'string' ? item.chain : null;
      const network = typeof item?.network === 'string' ? item.network : 'mainnet';
      const heightAtomic = item?.tip?.heightAtomic;
      const blockHash = item?.tip?.blockHash ?? item?.tip?.hash ?? null;
      if (chain && heightAtomic != null) {
        this.tracker.setTrustedTip({
          chain,
          network,
          heightAtomic: String(heightAtomic),
          blockHash: typeof blockHash === 'string' ? blockHash : null,
        });
      }
    }
  }

  observe(
    source: SourceEntryLike | null | undefined,
    options?: ObserveSourceOptions,
  ): SourceHealthEvaluation {
    return this.tracker.observe(source, options);
  }

  peek(
    source: SourceEntryLike | null | undefined,
    options?: ObserveSourceOptions,
  ): SourceHealthEvaluation {
    return this.tracker.peek(source, options);
  }

  observeBatch(
    sources: readonly SourceEntryLike[],
    optionsFor?: (source: SourceEntryLike) => ObserveSourceOptions,
  ): Map<string, SourceHealthEvaluation> {
    return this.tracker.observeBatch(sources, optionsFor);
  }

  resetScope(chain?: string | null, network?: string | null): void {
    this.tracker.resetScope(chain, network);
  }
}
