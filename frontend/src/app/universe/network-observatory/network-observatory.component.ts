import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subject, Subscription, catchError, combineLatest, map, merge, of, startWith, switchMap } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { templateWeight } from '../intelligence-platform/mining-template-observation';
import { nextBlock, nodeSays, programName, templatesFit } from './next-block';
import { PageStateComponent } from '../page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

import {
  BlockTemplateComparison,
  ObserverNode,
  PropagationObservation,
} from '@app/universe/universe.types';

/**
 * unavailable: the owned node observation behind every read is down (503
 * owned-node-unavailable or another 5xx) and a retry can help; error: any
 * other failure, including a route this deployment does not serve.
 */
interface NetworkViewModel {
  readonly kind: 'loading' | 'ready' | 'unavailable' | 'error';
  readonly nodes?: ObserverNode[];
  readonly propagation?: PropagationObservation;
  readonly templates?: BlockTemplateComparison;
  readonly message?: string;
  /** The backend's typed reason, for example owned-node-unavailable. */
  readonly stage?: string;
}

/** One read that ended, well or badly, so that one failure does not hide the others. */
interface Read<T> { readonly value?: T; readonly error?: unknown; }
const answer = <T>(read: Observable<T>): Observable<Read<T>> => read.pipe(map((value): Read<T> => ({ value })), catchError((error: unknown) => of<Read<T>>({ error })));

@Component({
  selector: 'app-network-observatory',
  templateUrl: './network-observatory.component.html',
  styleUrls: ['./network-observatory.component.scss'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkObservatoryComponent implements OnInit, OnDestroy {
  private readonly state = new BehaviorSubject<NetworkViewModel>({ kind: 'loading' });
  private readonly retry$ = new Subject<void>();
  private subscription?: Subscription;
  readonly vm$: Observable<NetworkViewModel> = this.state.asObservable();

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private selectedState: StateService,
  ) {
    this.seo.setTitle('What our node sees');
  }

  ngOnInit(): void {
    // A node list the source could not answer is a failure with its reason,
    // not an empty list. Retry re-runs all three reads; a click while one attempt is in flight
    // cancels it.
    this.subscription = merge(
      this.retry$.pipe(map(() => this.selectedNetwork())),
      this.selectedState.networkChanged$.pipe(map(network => this.selectedNetwork(network))),
    ).pipe(
      startWith(this.selectedNetwork()),
      switchMap(expectedNetwork => combineLatest([
        answer(this.api.getObserverNodes$()),
        answer(this.api.getPropagationObservation$()),
        answer(this.api.getBlockTemplateComparison$()),
      ]).pipe(
        map(([nodes, seen, next]): NetworkViewModel => {
          const templates = templatesFit(next.value, expectedNetwork) ? next.value : undefined;
          const lost = [nodes, seen, next].find(read => 'error' in read);
          // The next block does not depend on the node list, so it stays when that is missing.
          if (lost) { return { ...this.failure(lost.error), templates }; }
          if (!templates || !Array.isArray(nodes.value?.nodes) || nodes.value.nodes.some(node => node.network !== expectedNetwork) || seen.value?.network !== expectedNetwork) {
            return this.failure(new Error('Observer facts do not match the selected network. Retry on the intended source.'));
          }
          return { kind: 'ready', nodes: nodes.value.nodes, propagation: seen.value, templates };
        }),
        startWith<NetworkViewModel>({ kind: 'loading' }),
      )),
    ).subscribe((vm) => this.state.next(vm));
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  retry(): void {
    this.retry$.next();
  }

  private selectedNetwork(network = this.selectedState.network): string {
    return network || this.selectedState.env.ROOT_NETWORK || 'mainnet';
  }

  private failure(error: any): NetworkViewModel {
    const reason = classifyLoadFailure(error);
    const stage = typeof error?.error?.stage === 'string' ? error.error.stage : undefined;
    const message = typeof error?.error?.error === 'string' ? error.error.error : error instanceof Error && !(error as any).status ? error.message : loadFailureMessage(reason);
    return { kind: reason === 'unavailable' || reason === 'timeout' || reason === 'network' ? 'unavailable' : 'error', message, stage };
  }

  templateWeight = templateWeight;
  readonly block = nextBlock; readonly says = nodeSays; readonly program = programName;

  /** A value one local observer did not measure is shown as exactly that. */
  measured(value: number | null | undefined, unit: string): string {
    return value === null || value === undefined ? 'not measured' : `${value} ${unit}`;
  }
}
