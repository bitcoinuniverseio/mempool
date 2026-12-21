import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, catchError, combineLatest, map, of, startWith, timeout } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { WebsocketService } from '@app/services/websocket.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { PulseEvent, PulseState, UniversePulseService } from '@app/universe/universe-pulse.service';
import {
  ExplorerProtocolDefinition,
  ProtocolsResponse,
  SourceEntry,
  SourcesResponse,
} from '@app/universe/universe.types';
import { shortenIdentifier } from '@app/universe/universe-evidence';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PROTOCOL_LOGOS } from '../protocol-badge/protocol-badge.component';

interface ProtocolShare {
  readonly protocolId: string;
  readonly displayName: string;
  readonly count: number;
  /** Whole percent of checked transactions. Never rounded up from zero. */
  readonly percent: number;
}

interface PulseViewModel {
  readonly pulse: PulseState;
  readonly shares: readonly ProtocolShare[];
  readonly names: ReadonlyMap<string, string>;
  readonly sources: readonly SourceEntry[] | null;
  readonly pinnedProtocols: readonly string[];
}

/**
 * Live protocol activity, measured rather than asserted.
 *
 * The page states exactly what it sampled and how it counted, because a
 * "trending protocol" that cannot be reproduced from published numbers is
 * decoration. Everything shown here is derived from transactions the asset
 * authority answered for since the page opened.
 */
import { ArtWallComponent } from '@app/universe/art/art-wall.component';

/** Detector hints that say nothing beyond the protocol tag already shown. */
const PROTOCOL_ONLY_HINTS = new Set(['Runestone', 'Alkanes', 'Inscription', 'Bitmap']);

@Component({
  selector: 'app-universe-pulse',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ArtWallComponent],
  templateUrl: './pulse.component.html',
  styleUrls: ['./pulse.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PulseComponent implements OnInit, OnDestroy {
  vm$: Observable<PulseViewModel>;
  selectedProtocol: string | null = null;
  readonly shorten = shortenIdentifier;
  /** Official marks of the protocols Pulse watches, shown while nothing has moved yet. */
  /** Official marks on the tile they were drawn for, so a white mark never vanishes. */
  readonly watchLogos: ReadonlyArray<{ id: string; name: string; src: string; tile: 'light' | 'dark' }> = [
    { id: 'ordinals', name: 'Ordinals', ...PROTOCOL_LOGOS.ordinals },
    { id: 'runes', name: 'Runes', ...PROTOCOL_LOGOS.runes },
    { id: 'brc20', name: 'BRC-20', ...PROTOCOL_LOGOS.brc20 },
    { id: 'stamps', name: 'Stamps', ...PROTOCOL_LOGOS.stamps },
    { id: 'alkanes', name: 'Alkanes', ...PROTOCOL_LOGOS.alkanes },
  ];

  constructor(
    private pulse: UniversePulseService,
    private api: UniverseApiService,
    private local: UniverseLocalService,
    private websocketService: WebsocketService,
    private seo: SeoService,
  ) {}

  get isPaused(): boolean {
    return this.pulse.isPaused;
  }

  togglePause(): void {
    this.pulse.togglePause();
  }

  selectProtocol(protocolId: string | null): void {
    this.selectedProtocol = this.selectedProtocol === protocolId ? null : protocolId;
  }

  visibleEvents(events: readonly PulseEvent[]): readonly PulseEvent[] {
    if (!this.selectedProtocol) {
      return events;
    }
    return events.filter((event) => event.protocolIds.includes(this.selectedProtocol!));
  }

  ngOnInit(): void {
    this.seo.setTitle('Live protocol activity');
    // The pulse reads the same mempool feed the dashboard uses, so the socket
    // subscription is the ordinary one, not a new channel.
    this.websocketService.want(['blocks', 'stats', 'mempool-blocks']);
    this.pulse.start();

    const names$ = this.api.getProtocols$().pipe(
      timeout({ first: 15_000 }),
      map((response: ProtocolsResponse) => nameIndex(response.protocols || [])),
      catchError(() => of(new Map<string, string>())),
      startWith(new Map<string, string>()),
    );
    const sources$ = this.api.getSources$().pipe(
      timeout({ first: 15_000 }),
      map((response: SourcesResponse) => response.sources || []),
      catchError(() => of(null)),
      startWith(null),
    );

    this.vm$ = combineLatest([
      this.pulse.state$,
      names$,
      sources$,
      this.local.preferences$.pipe(map((prefs) => prefs.pinnedProtocols || [])),
    ]).pipe(
      map(([pulse, names, sources, pinnedProtocols]): PulseViewModel => ({
        pulse,
        names,
        sources,
        pinnedProtocols,
        shares: sharesOf(pulse, names),
      })),
    );
  }

  ngOnDestroy(): void {
    this.pulse.stop();
  }

  actionSummary(event: PulseEvent): string {
    if (!event.actions?.length) {
      // A hint that only names the protocol repeats the tag beside it.
      const said = (event.hint || '').split(',').map((part) => part.trim()).filter((part) => part && !PROTOCOL_ONLY_HINTS.has(part));
      return said.join(', ');
    }
    const types = [...new Set(event.actions.map((action) => action.actionType).filter(Boolean))];
    return types.join(', ');
  }

  statusLabel(event: PulseEvent): string {
    switch (event.status) {
      case 'mempool-candidate':
        return $localize`:@@universe.pulse.status-pending:Pending`;
      case 'confirmed':
        return $localize`:@@universe.pulse.status-confirmed:Confirmed`;
      case 'replaced':
        return $localize`:@@universe.pulse.status-replaced:Replaced`;
      case 'orphaned':
        return $localize`:@@universe.pulse.status-orphaned:Orphaned`;
      default:
        return $localize`:@@universe.pulse.status-enriching:Reading evidence`;
    }
  }

  statusTone(event: PulseEvent): string {
    switch (event.status) {
      case 'confirmed': return 'proven';
      case 'mempool-candidate': return 'pending';
      case 'replaced':
      case 'orphaned': return 'unavailable';
      default: return 'partial';
    }
  }

  logo(protocolId: string): { src: string; tile: 'light' | 'dark' } | null {
    return PROTOCOL_LOGOS[protocolId] ?? null;
  }

  readySourceCount(sources: readonly SourceEntry[] | null): number {
    return (sources || []).filter((source) => source.ready === true && source.status === 'ready').length;
  }

  trackByShare(index: number, share: ProtocolShare): string {
    return share.protocolId;
  }

  trackByEvent(index: number, event: PulseEvent): string {
    return event.txid;
  }
}

function nameIndex(protocols: readonly ExplorerProtocolDefinition[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const protocol of protocols) {
    // The display name reads as a word ("Runes"); the short name is often a
    // ticker in capitals ("RUNES"). Prefer the word unless it is long.
    const display = protocol.displayName && protocol.displayName.length <= 16 ? protocol.displayName : '';
    names.set(protocol.id, display || protocol.shortName || protocol.displayName || protocol.id);
  }
  return names;
}

/**
 * Percentages are floored, so a protocol seen in a handful of transactions
 * reads as the small share it is instead of being rounded up into significance.
 */
export function sharesOf(
  pulse: PulseState,
  names: ReadonlyMap<string, string>,
): ProtocolShare[] {
  const shares: ProtocolShare[] = [];
  for (const [protocolId, count] of pulse.protocolCounts) {
    shares.push({
      protocolId,
      count,
      displayName: names.get(protocolId) || protocolId,
      percent: pulse.checked > 0 ? Math.floor((count * 100) / pulse.checked) : 0,
    });
  }
  return shares.sort((a, b) => b.count - a.count || a.protocolId.localeCompare(b.protocolId));
}
