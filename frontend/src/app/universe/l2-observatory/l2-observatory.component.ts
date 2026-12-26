import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subscription, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { formatAtomicAmount } from '../universe-evidence';
import { PageStateComponent } from '../page-state/page-state.component';
import { sourceOff } from '../page-state/source-off';
import { about, bridgeState, disputeSays, whoYouTrust } from './bridge-look';

import {
  L2BridgeSystem,
  L2Challenge,
} from '@app/universe/universe.types';

interface L2ViewModel {
  readonly kind: 'loading' | 'ready' | 'error';
  readonly systems?: L2BridgeSystem[];
  readonly challenges?: L2Challenge[];
  readonly message?: string;
  /** No source is connected, which is not a failed read. */
  readonly off?: boolean;
  /** One bridge was asked for by its address. */
  readonly one?: boolean;
}

@Component({
  selector: 'app-l2-observatory',
  templateUrl: './l2-observatory.component.html',
  styleUrls: ['./l2-observatory.component.scss'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class L2ObservatoryComponent implements OnInit, OnDestroy {
  private readonly state = new BehaviorSubject<L2ViewModel>({ kind: 'loading' });
  readonly vm$: Observable<L2ViewModel> = this.state.asObservable();
  private reads?: Subscription;
  private readonly again = new BehaviorSubject<void>(undefined);
  readonly about = about; readonly stateOf = bridgeState; readonly says = disputeSays; readonly trust = whoYouTrust;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    @Optional() private networkState: StateService = null,
    @Optional() private route: ActivatedRoute = null,
  ) {
    this.seo.setTitle('Bitcoin bridges');
  }

  ngOnInit(): void {
    const network = this.networkState?.networkChanged$.pipe(startWith(this.networkState.network), distinctUntilChanged()) ?? of(null);
    this.reads = combineLatest([this.route?.paramMap ?? of(null), network, this.again]).pipe(
      switchMap(([params]) => {
        const systemId = params?.get('systemId'), one = Boolean(systemId);
        this.state.next({ kind: 'loading', one });
        const systems = systemId ? this.api.getL2System$(systemId).pipe(map(system => {
          if (!system || system.id !== systemId) { throw new Error('The bridge detail does not match the selected system.'); }
          return { systems: [system] };
        })) : this.api.getL2Systems$();
        // Failed reads remain an error; an unavailable source cannot become an empty directory.
        return combineLatest([systems, this.api.getL2Challenges$(systemId ?? undefined)]).pipe(
          map(([systemsData, challengesData]): L2ViewModel => {
            if (!Array.isArray(systemsData?.systems) || !Array.isArray(challengesData?.challenges)) { throw new Error('The bridge source returned incomplete observations.'); }
            if (systemId && challengesData.challenges.some(challenge => !challenge || challenge.systemId !== systemId)) { throw new Error('The challenges do not match the selected bridge system.'); }
            return { kind: 'ready', one, systems: systemsData.systems, challenges: challengesData.challenges };
          }),
          catchError(error => of<L2ViewModel>({ kind: 'error', one, off: sourceOff(error), message: loadFailureMessage(classifyLoadFailure(error)) })),
        );
      }),
    ).subscribe((vm) => this.state.next(vm));
  }

  ngOnDestroy(): void {
    this.reads?.unsubscribe();
    this.state.next({ kind: 'loading' });
    this.state.complete();
  }

  retry(): void { this.again.next(); }
  nameOf(id: string, systems: readonly L2BridgeSystem[] = []): string { return systems.find(system => system.id === id)?.name ?? id; }
  /** How much a bridge holds next to the biggest one, in percent. */
  share(system: L2BridgeSystem, systems: readonly L2BridgeSystem[] = []): number | null {
    const sats = systems.map(({ lockedBtcSats }) => this.lockedReserve(lockedBtcSats) === 'Not reported' ? 0n : BigInt(lockedBtcSats));
    const most = sats.reduce((a, b) => a > b ? a : b, 0n), own = sats[systems.indexOf(system)] ?? 0n;
    return systems.length > 1 && own > 0n ? Number(own * 1000n / most) / 10 : null;
  }

  lockedReserve(value: unknown): string {
    if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,19})$/.test(value) || BigInt(value) > 18446744073709551615n) { return 'Not reported'; }
    return formatAtomicAmount(value, 8) + ' BTC';
  }
}
