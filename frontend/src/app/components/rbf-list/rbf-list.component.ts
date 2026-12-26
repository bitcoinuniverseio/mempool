import { Component, OnInit, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, combineLatest, merge, Observable, Subject, Subscription } from 'rxjs';
import { distinctUntilChanged, filter, map, shareReplay, startWith, switchMap, takeUntil, tap } from 'rxjs/operators';
import { RbfReadState, rbfRead$, validRbfList } from '@app/services/rbf-history-state';
import { WebsocketService } from '@app/services/websocket.service';
import { RbfTree } from '@interfaces/node-api.interface';
import { ApiService } from '@app/services/api.service';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { OpenGraphService } from '@app/services/opengraph.service';
import { seoDescriptionNetwork } from '@app/shared/common.utils';

@Component({
  selector: 'app-rbf-list',
  templateUrl: './rbf-list.component.html',
  styleUrls: ['./rbf-list.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RbfList implements OnInit, OnDestroy {
  rbfTrees$: Observable<RbfTree[]>;
  nextRbfSubject = new BehaviorSubject(null);
  urlFragmentSubscription: Subscription;
  fullRbf: boolean;
  isLoading = true;
  loadError: string | null = null;
  private destroyed = false;
  private readonly destroyed$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    public stateService: StateService,
    private websocketService: WebsocketService,
    private seoService: SeoService,
    private ogService: OpenGraphService,
  ) { }

  ngOnInit(): void {
    this.rbfTrees$ = combineLatest([
      this.route.fragment.pipe(map(fragment => fragment === 'fullrbf'), distinctUntilChanged()),
      this.stateService.networkChanged$.pipe(startWith(this.stateService.network), distinctUntilChanged()),
    ]).pipe(
      tap(([fullRbf]) => { this.fullRbf = fullRbf; this.websocketService.startTrackRbf(fullRbf ? 'fullRbf' : 'all'); }),
      switchMap(([fullRbf, network]) => merge(
        this.nextRbfSubject.pipe(switchMap(() => rbfRead$(() => this.apiService.getRbfList$(fullRbf), validRbfList))),
        this.stateService.rbfLatest$.pipe(map(value => ({ status: 'ready', value } as RbfReadState<RbfTree[]>))),
        // Only the server can take the history away. A lost live connection leaves the loaded list alone.
        this.stateService.rbfHistoryAvailability$.pipe(filter(status => status === 'unavailable'), map(() => ({ status: 'unavailable' } as RbfReadState<RbfTree[]>))),
      ).pipe(
        filter(() => network === this.stateService.network),
        map(state => state.status === 'ready' && (!validRbfList(state.value) || !this.stateService.rbfHistoryState.canUseHistory()) ? { status: 'unavailable' } as RbfReadState<RbfTree[]> : state),
      )),
      takeUntil(this.destroyed$),
      tap(state => {
        this.isLoading = state.status === 'loading';
        this.loadError = state.status === 'unavailable' ? 'Replaced payments could not be loaded.' : null;
      }),
      map(state => state.status === 'ready' ? state.value : []),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.seoService.setTitle($localize`:@@5e3d5a82750902f159122fcca487b07f1af3141f:RBF Replacements`);
    this.seoService.setDescription($localize`:@@meta.description.rbf-list:See the most recent RBF replacements on the Bitcoin${seoDescriptionNetwork(this.stateService.network)} network, updated in real-time.`);
  }

  /**
   * How far the fee rate moved from the first version of a payment to the
   * latest one, or null when it was never replaced or carries no size.
   */
  feeChange(tree: RbfTree): string | null {
    const firstVersion = (node: RbfTree): RbfTree => node.replaces?.length
      ? node.replaces.map(firstVersion).reduce((oldest, next) => next.time < oldest.time ? next : oldest)
      : node;
    const first = firstVersion(tree);
    if (first === tree || !(first.tx.fee > 0) || !(first.tx.vsize > 0) || !(tree.tx.vsize > 0)) { return null; }
    const ratio = (tree.tx.fee / tree.tx.vsize) / (first.tx.fee / first.tx.vsize);
    if (!Number.isFinite(ratio)) { return null; }
    if (ratio >= 10) { return `${Math.round(ratio)}×`; }
    const percent = Math.round((ratio - 1) * 100);
    return `${percent > 0 ? '+' : ''}${percent}%`;
  }

  retryLoad(): void {
    if (!this.destroyed) { this.nextRbfSubject.next(null); }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.destroyed$.next(); this.destroyed$.complete();
    this.urlFragmentSubscription?.unsubscribe();
    this.websocketService.stopTrackRbf();
  }
}
