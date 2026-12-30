import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, timer } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faBolt, faCircleCheck, faDatabase, faHourglassHalf, faNetworkWired, faQuestionCircle } from '@fortawesome/free-solid-svg-icons';
import { MempoolSection, NodeOverview } from './node-console.types';
import { grouped, software, Spoke, spokes } from './node-picture';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

import {
  bytes,
  chainHealth,
  duration,
  HealthLine,
  mempoolFullness,
  PeerBalance,
  peerBalance,
  percent,
  policyLines,
  sectionsAnswered,
} from './node-view';

/** How often the page reloads while it is open. */
const REFRESH_MS = 15_000;

/**
 * What the node serving this explorer actually is.
 *
 * Every section reports its own state, so a node that answers about its
 * chain but not its peers gives a page with the chain on it and a stated
 * reason where the peers would be. That is the point of the page: an
 * explorer that will not say what it is running is asking to be trusted for
 * no reason.
 *
 * No address appears anywhere here. A peer's location is this node's
 * topology, and the server removes it before the counts are built.
 */
@Component({
  selector: 'app-node-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FontAwesomeModule],
  templateUrl: './node-overview.component.html',
  styleUrls: ['./node-picture.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeOverviewComponent implements OnInit, OnDestroy {
  overview: NodeOverview | null = null;
  health: HealthLine | null = null;
  policy: string[] = [];
  balance: PeerBalance | null = null;
  ring: Spoke[] = [];
  readonly icons = { ask: faQuestionCircle, good: faCircleCheck, wait: faHourglassHalf, waiting: faHourglassHalf, links: faNetworkWired, fee: faBolt, disk: faDatabase };
  fullness: number | null = null;
  answered = { ready: 0, total: 0 };
  error: string | null = null;
  loading = true;

  private subscription: Subscription | null = null;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@node.overview.title2:Our Bitcoin node`);
    this.start();
  }

  /** Starts asking, and starts again after a failure ended the last run. */
  start(): void {
    this.subscription?.unsubscribe();
    this.loading = true;
    this.subscription = timer(0, REFRESH_MS)
      .pipe(switchMap(() => this.api.getNodeOverview$()))
      .subscribe({
        next: (overview) => {
          this.overview = overview;
          this.health = chainHealth(overview.chain);
          this.policy = policyLines(overview.mempool);
          this.balance = peerBalance(overview.peers);
          this.fullness = mempoolFullness(overview.mempool);
          this.answered = sectionsAnswered(overview);
          const net = overview.network.data;
          this.ring = net ? spokes(net.connectionsOut, net.connectionsIn) : [];
          this.error = null;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: () => {
          this.loading = false;
          // The overview answers even when every section is silent, so a
          // failure here is the route itself being unreachable.
          this.error = $localize`:@@node.overview.failed:Node data is not available right now.`;
          this.cd.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  size(value: number | null): string {
    return bytes(value);
  }

  ago(seconds: number | null): string {
    return duration(seconds);
  }

  ratio(value: number): string {
    return percent(value);
  }

  /** The verdict in as few words as will say it. */
  get verdict(): string {
    switch (this.health?.health) {
      case 'ready': return $localize`:@@node.verdict.ready:Up to date`;
      case 'catching-up': return $localize`:@@node.verdict.behind:Catching up`;
      case 'degraded': return $localize`:@@node.verdict.checking:Still checking blocks`;
      default: return $localize`:@@node.verdict.silent:Not answering right now`;
    }
  }

  get tone(): string {
    const health = this.health?.health;
    return health === 'ready' ? 'np-tone-ready' : health === 'unavailable' || !health ? 'np-tone-silent' : 'np-tone-behind';
  }

  get netLabel(): string {
    const net = this.overview?.network.data;
    return net
      ? $localize`:@@node.net.label:Connected to ${grouped(net.connections)}:COUNT: other Bitcoin nodes`
      : $localize`:@@node.net.unknown:Connections are not available right now`;
  }

  get fullLabel(): string {
    return $localize`:@@node.pool.full:${Math.floor((this.fullness ?? 0) * 100)}:PERCENT:% of its space used`;
  }

  /** The floor in force now: it rises above the node's own setting when space runs out. */
  floor(pool: MempoolSection): number {
    return Math.max(pool.minRelayFeeSatPerVb, pool.mempoolMinFeeSatPerVb);
  }

  named(subversion: string): string {
    return software(subversion);
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByName(_index: number, entry: { name: string }): string {
    return entry.name;
  }

  trackByNetwork(_index: number, entry: { network: string }): string {
    return entry.network;
  }

  trackBySubversion(_index: number, entry: { subversion: string }): string {
    return entry.subversion;
  }
}
