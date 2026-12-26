import { rbfRead$, validRbfHistory } from '@app/services/rbf-history-state';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { ApiService } from '@app/services/api.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { StateService } from '@app/services/state.service';
import { readGraphTransaction, readGraphOutspends, readGraphReplacements, readGraphPackage } from './provenance-sources';
import { PageStateComponent } from '../page-state/page-state.component';
import { formatAtomicAmount } from '../universe-evidence';
import { RbfTree } from '@interfaces/node-api.interface';
import { Observable, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, shareReplay, startWith, switchMap, take } from 'rxjs/operators';
import {
  ProvenanceGraph,
  graphFlow,
  buildProvenanceGraph,
  graphCsv,
  graphJson,
} from './provenance-graph';

/**
 * The provenance of one transaction, drawn and stated.
 *
 * Cards show where coins came from and went; nothing here infers ownership.
 * Every card links to the object it stands for, and the exports carry the
 * same facts as data.
 *
 * Each source fails alone. A transaction whose replacement history or
 * package cannot be read still shows its value flow, with a note saying
 * exactly what was unavailable, because a missing extra is not a missing
 * graph.
 */

interface SourceState {
  readonly rbf: RbfTree | null;
  readonly replaces: readonly string[];
  readonly rbfAvailable: boolean;
  readonly packageTxids: readonly string[];
  readonly packageAvailable: boolean;
}

@Component({
  selector: 'app-universe-provenance-graph',
  standalone: true,
  imports: [CommonModule, AsyncPipe, PageStateComponent],
  templateUrl: './provenance-graph.component.html',
  styleUrls: ['./provenance-graph.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProvenanceGraphComponent {
  /** Words the template chooses between. */
  readonly words = { off: $localize`:@@mempool.came.off:This payment is not loading right now.`, fewer: $localize`:@@mempool.came.fewer:Show fewer`, all: $localize`:@@mempool.came.all:Show all` };
  private readonly network = inject(StateService);
  private selectedNetwork = this.network.network;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly electrsApi = inject(ElectrsApiService);
  private readonly apiService = inject(ApiService);
  private readonly universeApi = inject(UniverseApiService);

  /** The whole picture, or the reason there is none. */
  readonly result$ = combineLatest([
    this.route.paramMap.pipe(map(params => (params.get('txid') ?? '').toLowerCase())),
    this.network.networkChanged$.pipe(startWith(this.network.network), distinctUntilChanged()),
  ]).pipe(
    distinctUntilChanged(([oldId, oldNetwork], [id, network]) => oldId === id && oldNetwork === network),
    switchMap(([txid, network]) => {
      this.selectedNetwork = network;
      this.all = false;
      return this.load(txid).pipe(startWith({ state: 'loading', txid, graph: null, extras: null } as LoadResult));
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly flow$ = this.result$.pipe(map((result) => result.graph ? graphFlow(result.graph, result.txid) : null));
  /** How many coins each side shows at first. */
  readonly few = 6;
  all = false;

  private load(txid: string): Observable<LoadResult> {
    if (!/^[0-9a-f]{64}$/i.test(txid)) {
      return of({ state: 'invalid', txid, graph: null, extras: null } as LoadResult);
    }
    return forkJoin({
      tx: this.electrsApi.getTransaction$(txid).pipe(take(1), catchError(() => of(null))),
      outspends: this.electrsApi.getOutspends$(txid).pipe(take(1), catchError(() => of(null))),
      rbf: rbfRead$(() => this.apiService.getRbfHistory$(txid), validRbfHistory).pipe(filter(state => state.status !== 'loading'), map(state => state.status === 'ready' ? state.value : null), take(1)),
      pack: this.universeApi.getMempoolPackage$(txid).pipe(take(1), catchError(() => of(null))),
    }).pipe(map(({ tx, outspends, rbf, pack }) => {
      const transaction = readGraphTransaction(tx, txid);
      if (!transaction) {
        return { state: 'unavailable', txid, graph: null, extras: null } as LoadResult;
      }
      const history = readGraphReplacements(rbf, txid);
      const packageIds = readGraphPackage(pack, txid);
      const extras: SourceState = {
        rbf: history.rbf, replaces: history.replaces, rbfAvailable: history.available,
        packageTxids: packageIds ?? [], packageAvailable: packageIds !== null,
      };
      const graph = buildProvenanceGraph(transaction, readGraphOutspends(outspends, transaction.outputs.length), {
        rbfHistory: extras.rbf, rbfAvailable: extras.rbfAvailable, replaces: extras.replaces, packageTxids: extras.packageTxids,
      });
      const unavailable: string[] = [];
      if (!extras.packageAvailable && transaction.confirmed === false) {
        unavailable.push($localize`:@@mempool.came.no-partners:We could not check which waiting payments belong to it.`);
      }
      const stated: ProvenanceGraph = {
        ...graph,
        notes: [...graph.notes, ...unavailable],
      };
      return { state: 'ready', txid, graph: stated, extras } as LoadResult;
    }));
  }

  btc(sats: number | null): string { return sats === null ? $localize`:@@mempool.came.no-amount:Amount not known` : `${formatAtomicAmount(String(sats), 8)} BTC`; }
  share(sats: number | null, most: number): number { return sats && most ? sats / most * 100 : 0; }
  /** A plain click stays in the app. Any other click is left to the browser. */
  follow(event: MouseEvent, path: string | null): void {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { return; }
    event.preventDefault(); this.open(path);
  }

  networkPath(path: string | null): string | null {
    return path ? `${this.selectedNetwork ? '/' + this.selectedNetwork : ''}${path}` : null;
  }

  open(path: string | null): void {
    if (path) {
      this.router.navigateByUrl(this.networkPath(path));
    }
  }

  download(graph: ProvenanceGraph, format: 'json' | 'csv'): void {
    const content = format === 'json' ? graphJson(graph) : graphCsv(graph);
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `provenance-${graph.nodes.find((node) => node.kind === 'transaction')?.path.split('/').pop() ?? 'graph'}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  }
}

interface LoadResult {
  readonly state: 'loading' | 'ready' | 'unavailable' | 'invalid';
  readonly txid: string;
  readonly graph: ProvenanceGraph | null;
  readonly extras: SourceState | null;
}
