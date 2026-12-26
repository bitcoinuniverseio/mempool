import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BehaviorSubject, Subscription, catchError, defer, finalize, of, take, tap, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { UniverseApiService } from '../universe-api.service';
import { checkedZcashHistory, signedZec, ZcashPoolHistory } from './zcash-history-view';

@Component({ selector: 'app-zcash-history', standalone: true, imports: [CommonModule], styleUrls: ['../product-page.scss', './zcash-privacy.component.scss'], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <section class="panel" *ngIf="vm$ | async as vm" aria-label="Pool history">
    <h2>Pool history</h2>
    <button type="button" class="act" [disabled]="vm.pending" (click)="start()" *ngIf="!vm.pending && !vm.error">{{ vm.history ? 'Refresh' : 'Show history' }}</button>
    <button type="button" class="act" *ngIf="vm.history?.status === 'PARTIAL'" [disabled]="vm.pending" (click)="continueWindow()">Load more</button>
    <button type="button" class="act" *ngIf="vm.error" [disabled]="vm.pending" (click)="retry()">Try again</button>
    <button type="button" class="act" *ngIf="vm.pending" (click)="cancel()">Cancel</button>
    <p *ngIf="vm.pending" role="status">Loading…</p>
    <p *ngIf="vm.error" role="alert">{{ vm.error }}</p>
    <ng-container *ngIf="vm.history as history">
      <p class="asof">Blocks {{ history.coverage.fromHeight | number }} to {{ history.coverage.throughHeight | number }} · {{ history.source.observedAt | date: 'medium' }}</p>
      <p *ngIf="history.reorgRecovered || history.priorSnapshotArchivedThisRequest || history.interruptedWriteRecovered">The chain changed since the last load. This is a fresh view.</p>
      <div class="table-responsive" tabindex="0" role="region" aria-label="Pool history, scroll horizontally">
      <table class="data-table"><thead><tr><th>Block</th><th>Pool</th><th>Net change (ZEC)</th><th>Balance (ZEC)</th></tr></thead><tbody>
        <ng-container *ngFor="let block of history.blocks"><tr *ngFor="let pool of block.pools"><td>{{ block.height }}</td><td>{{ pool.id }}</td><td>{{ zec(pool.netChangeZat) }}</td><td>{{ zec(pool.balanceZat) }}</td></tr></ng-container>
      </tbody></table>
      </div>
    </ng-container>
  </section>` })
export class ZcashHistoryComponent implements OnInit, OnDestroy {
  private readonly view = new BehaviorSubject<{ pending: boolean; history?: ZcashPoolHistory; error?: string }>({pending: false});
  readonly vm$ = this.view.asObservable(); readonly zec = signedZec;
  private request?: Subscription; private context?: Subscription; private destroyed = false; private continuation = false;
  constructor(private api: UniverseApiService, private state: StateService) {}
  ngOnInit(): void { this.context = this.state.networkChanged$.subscribe(() => { this.request?.unsubscribe(); this.view.next({pending: false}); this.continuation = false; }); }
  start(): void { this.read(false); }
  continueWindow(): void { if (this.view.value.history?.status === 'PARTIAL') this.read(true); }
  retry(): void { if (this.view.value.error) this.read(this.continuation); }
  cancel(): void { this.request?.unsubscribe(); this.view.next({...this.view.value, pending: false, error: 'Cancelled. Loaded blocks are kept.'}); }
  private read(continuation: boolean): void {
    if (this.destroyed || this.view.value.pending) return;
    const prior = continuation ? this.view.value.history : undefined;
    const network = this.api.chainNetwork('zcash'); this.continuation = continuation;
    this.view.next({...this.view.value, pending: true, error: undefined});
    this.request = defer(() => this.api.getZcashPrivacyHistory$()).pipe(timeout(20000), take(1), tap(raw => {
      const history = checkedZcashHistory(raw, network, prior); this.view.next({pending: false, history});
    }), catchError(error => { this.view.next({...this.view.value, pending: false, error: $localize`:@@mempool.common.off:Not available right now.`}); return of(null); }),
    finalize(() => { if (!this.destroyed && this.view.value.pending) this.view.next({...this.view.value, pending: false}); })).subscribe();
  }
  ngOnDestroy(): void { this.destroyed = true; this.context?.unsubscribe(); this.request?.unsubscribe(); this.view.complete(); }
}
