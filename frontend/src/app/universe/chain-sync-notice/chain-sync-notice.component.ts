import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { Observable, combineLatest, filter, map, startWith } from 'rxjs';
import { ChainHealthService } from '../chain-health.service';
import { ChainCapabilityEnvelope, ExplorerChain } from '../universe.types';
import { nodeHealthLabel, readHealth } from '../multichain-explorer/chain-health';
import { explorerChainFromUrl, explorerChainName } from '../universe-chain-routing';
import { IBackendInfo } from '@interfaces/websocket.interface';

export interface ChainSyncNotice {
  readonly show: boolean;
  readonly behind: number;
  readonly blocks: number;
  readonly headers: number;
  readonly percent: number;
  readonly initial: boolean;
}

/**
 * One quiet line when the blocks on this site end before the newest one.
 *
 * Old blocks must never look like the present, so the page says where they
 * end. A source that is down is not the reader's problem and is never
 * announced: each page shows what it has.
 */
@Component({
  selector: 'app-universe-chain-sync-notice',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './chain-sync-notice.component.html',
  styleUrls: ['./chain-sync-notice.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainSyncNoticeComponent {
  endAt(chain: string, block: string): string { return $localize`:@@mempool.sync.end:${chain}:chain: blocks here end at ${block}:block:.`; }
  comingIn(chain: string): string { return $localize`:@@mempool.sync.in:The newest ${chain}:chain: blocks are still coming in.`; }
  onTheWay(count: string): string { return count === '1' ? $localize`:@@mempool.sync.one:1 newer one is on the way.` : $localize`:@@mempool.sync.many:${count}:n: newer ones are on the way.`; }
  notice$: Observable<IndependentChainNotice>;
  readonly name = explorerChainName;

  constructor(health: ChainHealthService, router: Router) {
    const chain$ = router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      startWith(null),
      map(() => explorerChainFromUrl(router.url)),
    );
    this.notice$ = combineLatest([chain$, health.state$]).pipe(map(([chain, state]) =>
      chainHealthNotice(state.capabilities.find(row => row.chain === chain) ?? null, chain, state.loading),
    ));
  }

}

/**
 * A gap of a block or two is ordinary propagation, not a sync problem, so the
 * notice only appears once the node is genuinely behind.
 */
export const CHAIN_SYNC_TOLERANCE_BLOCKS = 3;

export function chainSyncNotice(info: IBackendInfo | null): ChainSyncNotice {
  const sync = info?.chainSync;
  if (!sync || !Number.isFinite(sync.blocks) || !Number.isFinite(sync.headers)) {
    return { show: false, behind: 0, blocks: 0, headers: 0, percent: 0, initial: false };
  }
  const behind = Math.max(0, sync.headers - sync.blocks);
  const progress = Number(sync.verificationProgress);
  const percent = Number.isFinite(progress)
    ? Math.min(100, Math.max(0, Math.floor(progress * 100)))
    : 0;
  return {
    show: sync.initialBlockDownload || behind > CHAIN_SYNC_TOLERANCE_BLOCKS,
    behind,
    blocks: sync.blocks,
    headers: sync.headers,
    percent,
    initial: !!sync.initialBlockDownload,
  };
}

export interface IndependentChainNotice {
  show: boolean;
  chain: ExplorerChain;
  /** The newest block on this site, ready to read, or null when it was not reported. */
  block: string | null;
  /** How many newer blocks exist, ready to read, or null when nobody can say. */
  behind: string | null;
}

const grouped = (atomic: string): string => atomic.replace(/\B(?=(\d{3})+$)/g, ',');

export function chainHealthNotice(capability: ChainCapabilityEnvelope | null, chain: ExplorerChain, loading = false, now = Date.now()): IndependentChainNotice {
  const node = readHealth(capability)?.node, gap = node?.blocksBehindNetworkAtomic ?? null;
  // A missing, failed or old reading says nothing about the chain, and a block or two is ordinary travel time.
  const small = gap !== null && BigInt(gap) <= BigInt(CHAIN_SYNC_TOLERANCE_BLOCKS);
  return {
    show: !loading && nodeHealthLabel(capability, now) === 'Syncing' && !(small && gap !== '0'),
    chain,
    block: node?.heightAtomic ? grouped(node.heightAtomic) : null,
    behind: gap !== null && gap !== '0' ? grouped(gap) : null,
  };
}
