import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { catchError, combineLatest, map, of, startWith, Subscription, switchMap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { SimplicityApiService, SimplicityTransaction } from './simplicity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SimplicityHeadComponent, SIMPLICITY_STYLES } from './simplicity-look';

@Component({
  selector: 'app-simplicity-tx', standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, SimplicityHeadComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head heading="Contracts in this payment" i18n-heading="@@mempool.sc-tx.contracts-in-this-payment"></app-simplicity-head>
      <p class="panel" *ngIf="loading" role="status" i18n="@@mempool.common.loading">Loading…</p>
      <section class="panel" *ngIf="error">
        <div class="verdict quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M8 12h8" /></svg></div>
        <h2 i18n="@@mempool.sc-tx.not-available-right-now">Not available right now</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-tx.build-a-contract">Build a contract</a>
      </section>
      <ng-container *ngIf="transaction">
        <section class="panel" *ngIf="!transaction.has_simplicity"><h2 i18n="@@mempool.sc-tx.no-contract-ran-here">No contract ran here</h2></section>
        <section class="panel" *ngFor="let execution of transaction.executions">
          <ng-container *ngIf="execution.success"><div class="verdict good"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg></div></ng-container><ng-container *ngIf="!execution.success"><div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div></ng-container>
          <h2>{{ execution.success ? say.itOpened : say.itStayedShut }}</h2>
          <a class="btn btn-outline-primary" [routerLink]="['/liquid/simplicity/program' | relativeUrl, execution.program_id]" i18n="@@mempool.sc-tx.see-the-contract">See the contract</a>
          <details>
            <summary i18n="@@mempool.common.details">Details</summary>
            <dl>
              <dt i18n="@@mempool.watch.kind-payment">Payment</dt><dd>{{ transaction.txid }}</dd>
              <dt i18n="@@mempool.sc-tx.input">Input</dt><dd>{{ execution.input_index ?? say.notKnown }}</dd>
              <dt i18n="@@mempool.sc-tx.contract">Contract</dt><dd>{{ execution.program_id }}</dd>
              <dt i18n="@@mempool.sc-build.fingerprint-cmr">Fingerprint (CMR)</dt><dd>{{ execution.cmr }}</dd>
              <dt i18n="@@mempool.sc-build.cost">Cost</dt><dd>{{ execution.total_cost | number }}</dd>
              <dt i18n="@@mempool.sc-tx.memory-cells">Memory cells</dt><dd>{{ execution.total_cells | number }}</dd>
              <dt i18n="@@mempool.sc-tx.ran-at">Ran at</dt><dd>{{ execution.executed_at }}</dd>
              <ng-container *ngFor="let step of execution.steps"><dt i18n="@@mempool.sc-tx.step-n-n">Step {{ step.step }}: {{ step.node_name }}</dt><dd i18n="@@mempool.sc-tx.n-cost-n-memory-n">{{ step.expression }} (cost {{ step.cost }}, memory {{ step.memory_delta }})</dd></ng-container>
            </dl>
          </details>
        </section>
      </ng-container>
    </div>
  `,
  styles: [SIMPLICITY_STYLES],
})
export class SimplicityTxComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    itOpened: $localize`:@@mempool.sc-tx.it-opened:It opened`,
    itStayedShut: $localize`:@@mempool.sc-tx.it-stayed-shut:It stayed shut`,
    notKnown: $localize`:@@mempool.dlc-event.not-known:Not known`,
  };
  loading = true; error: string | null = null; transaction: SimplicityTransaction | null = null;
  private sub?: Subscription;
  constructor(private route: ActivatedRoute, private simplicityApi: SimplicityApiService, private cdr: ChangeDetectorRef, private state: StateService) {}
  ngOnInit(): void {
    this.sub = combineLatest([this.route.paramMap, this.state.networkChanged$.pipe(startWith(this.state.network))]).pipe(switchMap(([params]) => {
      this.transaction = null; this.error = null; this.loading = true; this.cdr.markForCheck();
      const id = params.get('txid');
      if (!id || !/^[a-f0-9]{64}$/i.test(id)) { this.error = 'A valid transaction ID is required.'; return of(null); }
      return this.simplicityApi.getTransactionExecution$(id).pipe(map(value => {
        if (value?.txid !== id || typeof value.has_simplicity !== 'boolean' || !Array.isArray(value.executions)
          || value.has_simplicity !== (value.executions.length > 0)
          || value.executions.some(execution => (execution.txid !== undefined && execution.txid !== id) || typeof execution.success !== 'boolean' || !Array.isArray(execution.steps))) throw Error('Mismatched execution');
        return value;
      }), catchError(() => { this.error = 'Transaction execution index is unavailable or returned mismatched evidence.'; return of(null); }));
    })).subscribe(value => { this.transaction = value; this.loading = false; this.cdr.markForCheck(); });
  }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
