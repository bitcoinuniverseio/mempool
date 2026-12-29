import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { StateService } from '@app/services/state.service';
import { UniverseWebsocketService, UniverseStreamState } from '@app/universe/universe-websocket.service';
import { merge } from 'rxjs';
import {
  BufferReport,
  ChannelSummary,
  EMPTY_FILTER,
  LiveEntry,
  LiveFilter,
  ageWords,
  appendEnvelopes,
  filterEntries,
  summarize,
} from './live-buffer';
import { LiveLane, LiveStory, lane, stories } from './live-view';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The live universe, on one page.
 *
 * What this page shows is exactly what this deployment's stream delivered
 * while the page has been open: the buffer is the truth, the scrubber walks
 * that buffer, and the status board says how old each channel's last word
 * is. Replay reaches back to the moment this view opened and no further,
 * and it says so instead of implying an archive.
 *
 * Pause freezes the view, not the recording: arrivals keep filling the
 * buffer while the visitor reads an earlier moment, and jumping back to
 * live catches up without gaps the buffer ever saw.
 */

const CHAINS = ['bitcoin', 'dogecoin', 'zcash'] as const;

const EMPTY_BUFFER: BufferReport = { entries: [], evicted: 0, duplicates: 0, gaps: [] };

type Verbose = 'off' | 'key';

@Component({
  selector: 'app-universe-live',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  templateUrl: './live-universe.component.html',
  styleUrls: ['./live-universe.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveUniverseComponent {
  private readonly stateService = inject(StateService);
  private readonly websocket = inject(UniverseWebsocketService);
  private readonly destroyRef = inject(DestroyRef);

  readonly buffer = signal<BufferReport>(EMPTY_BUFFER);
  readonly paused = signal(false);
  /** Where the view reads in the filtered buffer. At the end means live. */
  readonly position = signal<number | null>(null);
  readonly filter = signal<LiveFilter>({ ...EMPTY_FILTER });
  readonly verbosity = signal<Verbose>('key');
  readonly reducedMotion = signal(false);
  readonly announcement = signal('');
  private lastAnnounced = '';
  readonly now = signal(Date.now());

  private readonly statuses = toSignal(this.websocket.status$, { initialValue: {} as Readonly<Record<string, UniverseStreamState>> });
  readonly chains = CHAINS;
  readonly channels = ['chain-status', 'mempool-snapshot', 'candidate-buckets', 'confirmed-protocol-activity', 'block-assets'] as const;
  readonly completions = ['complete', 'partial', 'unavailable'] as const;

  constructor() {
    if (this.stateService.isBrowser && typeof matchMedia !== 'undefined') {
      const query = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion.set(query.matches);
      query.addEventListener?.('change', (event) => this.reducedMotion.set(event.matches));

      /**
       * IMPLEMENTATION-HANDOFF [API-05] API-05-LIVE-VIEW | F-FE-002 | FAIL.
       * stream$ currently supplies Mainnet Bitcoin even in selected Signet and
       * completes silently for a producer-rejected Dogecoin/Zcash test network.
       * 1. Consume API-04/API-05's explicit per-chain stream status beside data;
       *    show the actual network and unavailable/reconnecting reason without
       *    treating silence as an empty successful feed.
       * 2. Clear the prior context's visible buffer and resume state on network
       *    switch. Partition entries by chain+network+channel+snapshot and mark
       *    gaps/resync until an authoritative replacement snapshot arrives.
       * 3. Retain REST consumers and existing buffer/pause/filter controls while
       *    a stream is unavailable. Do not manufacture live events.
       * 4. Extend live-buffer.spec.ts and PROPOSED NEW live-universe.component.spec.ts
       *    for unsupported networks, offline/reconnect, resync and context switch;
       *    run targeted npm test, lint/build and actual Signet/justified Testnet UI.
       * Evidence frontend-source-reproductions.json; producer contract pinned in
       *    UniverseWebsocketService#API-05-WS. Dependencies API-02..API-04.
       * Rollback coordinated stream contract while preserving explicit status.
       */
      this.stateService.networkChanged$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.buffer.set(EMPTY_BUFFER);
        this.position.set(null);
      });
      this.websocket.status$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(statuses => {
        for (const state of Object.values(statuses)) {
          if (state.status === 'resync-required') {
            this.buffer.update(buffer => ({ ...buffer,
              entries: buffer.entries.filter(entry => !(entry.envelope.chain === state.chain && entry.envelope.network === state.network && entry.envelope.channel === state.channel)),
              gaps: buffer.gaps.filter(gap => !gap.key.startsWith(`${state.chain}/${state.network}/${state.channel}/`)) }));
          }
        }
      });
      merge(...CHAINS.map((chain) => this.websocket.stream$(chain)))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((envelope) => {
          const receivedAt = Date.now();
          this.now.set(receivedAt);
          this.buffer.set(appendEnvelopes(this.buffer(), [envelope], receivedAt));
          this.announceNews();
        });

      // Ages are words, not ticking numbers, so the page stays calm.
      const ageTimer = setInterval(() => this.now.set(Date.now()), 5_000);
      this.destroyRef.onDestroy(() => clearInterval(ageTimer));
    }
  }

  chainName(chain: string): string {
    return chain ? chain.charAt(0).toUpperCase() + chain.slice(1) : chain;
  }

  chainLogo(chain: string): string {
    return `/resources/universe/chains/${chain}.${chain === 'bitcoin' ? 'svg' : 'png'}`;
  }

  blockRoute(chain: string): string {
    return chain === 'bitcoin' ? '/block' : `/${chain}/block`;
  }

  /**
   * A chain is live while its updates keep arriving. One of its channels being
   * unavailable does not make the whole chain unavailable.
   */
  laneState(row: LiveLane): 'live' | 'waiting' | 'off' {
    if (row.lastReceivedAt !== null && this.now() - row.lastReceivedAt < QUIET_AFTER_MS) { return 'live'; }
    return this.statuses()[row.chain]?.status === 'unavailable' ? 'off' : 'waiting';
  }

  laneLabel(state: 'live' | 'waiting' | 'off'): string {
    if (state === 'live') { return $localize`:@@universe.live.receiving:Live`; }
    if (state === 'off') { return $localize`:@@universe.live.off:Not available`; }
    return $localize`:@@universe.live.connecting:Connecting`;
  }

  pulseLabel(row: LiveLane): string {
    return $localize`:@@universe.live.pulse-label:${row.beats.length}:COUNT: updates in the last two minutes`;
  }

  /** Speaks new blocks and replaced blocks. The routine updates stay silent. */
  private announceNews(): void {
    if (this.verbosity() === 'off' || this.paused()) { return; }
    const news = stories(this.buffer().entries).find((story) => story.kind === 'block' || story.kind === 'reorg');
    if (!news || news.key === this.lastAnnounced) { return; }
    this.lastAnnounced = news.key;
    const chain = this.chainName(news.chain);
    this.announcement.set(news.kind === 'block'
      ? $localize`:@@universe.live.say-block:${chain}:CHAIN: new block ${news.value}:HEIGHT:`
      : $localize`:@@universe.live.say-reorg:${chain}:CHAIN: blocks replaced, ${news.value}:COUNT:`);
  }

  readonly filtered = computed<readonly LiveEntry[]>(() =>
    filterEntries(this.buffer().entries, this.filter()));

  /** The slice the view reads: the paused position, or the live edge. */
  readonly visible = computed<readonly LiveEntry[]>(() => {
    const entries = this.filtered();
    const position = this.position();
    if (this.paused() && position !== null) {
      return entries.slice(0, position + 1).slice(-VISIBLE_ROWS);
    }
    return entries.slice(-VISIBLE_ROWS);
  });

  readonly lanes = computed<readonly LiveLane[]>(() =>
    CHAINS.map((chain) => lane(chain, this.buffer().entries, this.now())));

  readonly feed = computed<readonly LiveStory[]>(() => {
    const position = this.position();
    const entries = this.paused() && position !== null ? this.filtered().slice(0, position + 1) : this.filtered();
    return stories(entries).slice(0, VISIBLE_ROWS);
  });

  readonly silent = computed<boolean>(() => this.lanes().every((row) => this.laneState(row) === 'off'));

  readonly trackChain = (_: number, row: LiveLane): string => row.chain;
  readonly trackStory = (_: number, story: LiveStory): string => story.key;

  readonly summaries = computed<readonly ChannelSummary[]>(() =>
    summarize(this.buffer().entries, this.buffer().gaps));

  readonly scrubMax = computed<number>(() => Math.max(0, this.filtered().length - 1));

  setFilter(key: keyof LiveFilter, value: string): void {
    this.filter.set({ ...this.filter(), [key]: value === '' ? null : value });
    this.position.set(null);
  }

  togglePause(): void {
    if (this.paused()) {
      this.paused.set(false);
      this.position.set(null);
      return;
    }
    // Freezing the view at the newest filtered row; arrivals continue into
    // the buffer behind it.
    this.position.set(Math.max(0, this.filtered().length - 1));
    this.paused.set(true);
  }

  onScrub(value: number): void {
    this.paused.set(true);
    this.position.set(value);
  }

  setVerbosity(value: Verbose): void {
    this.verbosity.set(value);
  }

  /** An arrival's age in words, against the page's own clock. */
  ageWordsAt(receivedAt: number): string {
    return ageWords(receivedAt, this.now());
  }
}

const VISIBLE_ROWS = 30;
const QUIET_AFTER_MS = 60_000;
