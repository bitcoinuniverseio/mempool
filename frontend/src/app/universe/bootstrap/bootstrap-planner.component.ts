import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BootstrapApiService, BootstrapPlanRequest, NodeBootstrapPlan } from './bootstrap.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** A plan the backend refused, with the typed reason it named. */
export interface BootstrapPlanRejection {
  /** The backend's stage code, for example no-compatible-snapshot, or null when the request never got an answer body. */
  stage: string | null;
  httpStatus: number | null;
  message: string;
}

const GIB = 1073741824;

@Component({
  selector: 'app-bootstrap-planner',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1 i18n="@@mempool.plan-node.plan-a-node">Plan a node</h1>
      <nav class="nav nav-pills" aria-label="Node setup pages" i18n-aria-label="@@mempool.snapshot.node-setup-pages">
        <a *ngFor="let tab of tabs" class="nav-link" [class.active]="tab.path === '/planner'" [attr.aria-current]="tab.path === '/planner' ? 'page' : null" [routerLink]="'/node/bootstrap' + tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>

      <form class="panel" (ngSubmit)="calculatePlan()">
        <h2 i18n="@@mempool.plan-node.can-our-node-start-from-a-snapshot">Can our node start from a snapshot?</h2>
        <button class="btn btn-primary" type="submit" [disabled]="calculating">{{ calculating ? say.checking : say.check }}</button>
        <details><summary i18n="@@mempool.plan-node.options">Options</summary>
          <div class="fields">
            <label for="bootstrap-planner-bandwidth"><ng-container i18n="@@mempool.plan-node.download-speed-mbps">Download speed (Mbps)</ng-container><input type="number" inputmode="decimal" min="0" class="form-control" id="bootstrap-planner-bandwidth" name="bandwidth" placeholder="100" [(ngModel)]="bandwidthMbps" (ngModelChange)="clear()"></label>
            <label for="bootstrap-planner-disk"><ng-container i18n="@@mempool.plan-node.free-disk-gb">Free disk (GB)</ng-container><input type="number" inputmode="decimal" min="0" class="form-control" id="bootstrap-planner-disk" name="disk" placeholder="Measured for you" i18n-placeholder="@@mempool.plan-node.measured-for-you" [(ngModel)]="availableDiskGb" (ngModelChange)="clear()"></label>
            <label for="bootstrap-planner-height"><ng-container i18n="@@mempool.plan-node.snapshot-block">Snapshot block</ng-container><input type="number" inputmode="numeric" min="0" class="form-control" id="bootstrap-planner-height" name="height" placeholder="Newest" i18n-placeholder="@@mempool.silent.newest" [(ngModel)]="targetHeight" (ngModelChange)="clear()"></label>
          </div>
        </details>
      </form>

      <div aria-live="polite">
        <section *ngIf="rejection" class="panel answer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M8 12h8" /></svg>
          <h2>{{ rejectionTitle(rejection) }}</h2>
        </section>
        <section *ngIf="plan" class="panel answer">
          <svg class="good" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg>
          <h2 i18n="@@mempool.plan-node.yes-from-block-n">Yes, from block {{ plan.selected_snapshot.height | number }}</h2>
          <div class="disk">
            <p><b i18n="@@mempool.plan-node.n-gb-needed">{{ whole(plan.requirements.required_bytes) }} GB needed</b><span i18n="@@mempool.plan-node.n-gb-free">{{ whole(plan.requirements.free_bytes) }} GB free</span></p>
            <div class="bar" role="img" [attr.aria-label]="space(whole(plan.requirements.required_bytes), whole(plan.requirements.free_bytes))"><i [style.width.%]="filled"></i></div>
          </div>
          <p *ngIf="plan.estimates.snapshot_download_hours !== null" class="time"><ng-container i18n="@@mempool.plan-node.download-takes-about">Download takes about</ng-container>&ngsp;<b>{{ hours(plan.estimates.snapshot_download_hours).replace(' (assumed)', '') }}</b><ng-container *ngIf="plan.caller_declared.bandwidth_mbps" i18n="@@mempool.plan-node.at-n-mbps"> at {{ plan.caller_declared.bandwidth_mbps }} Mbps</ng-container></p>
          <p *ngIf="plan.caller_declared.matches_measurement === false" i18n="@@mempool.plan-node.you-entered-n-gb-we-measured-n-gb">You entered {{ plan.caller_declared.available_disk_gb }} GB. We measured {{ whole(plan.requirements.free_bytes) }} GB.</p>
          <a class="btn btn-outline-primary" [routerLink]="['/node/bootstrap/snapshot' | relativeUrl, plan.selected_snapshot.height]" i18n="@@mempool.plan-node.see-the-snapshot">See the snapshot</a>
          <details><summary i18n="@@mempool.plan-node.for-experts">For experts</summary>
            <dl>
              <dt i18n="@@mempool.plan-node.node">Node</dt><dd i18n="@@mempool.plan-node.bitcoin-core-n-block-n">Bitcoin Core {{ plan.node_version }}, block {{ plan.measured.tip_height | number }}</dd>
              <dt i18n="@@mempool.plan-node.can-load-a-snapshot">Can load a snapshot</dt><dd>{{ plan.measured.supports_loadtxoutset === null ? say.unknown : plan.measured.supports_loadtxoutset ? say.yes : say.no }}</dd>
              <dt i18n="@@mempool.plan-node.snapshot-block-hash">Snapshot block hash</dt><dd>{{ plan.selected_snapshot.block_hash }}</dd>
              <dt i18n="@@mempool.plan-node.file-sha-256">File SHA-256</dt><dd>{{ plan.selected_snapshot.sha256 }}</dd>
              <dt i18n="@@mempool.plan-node.coin-set-hash">Coin set hash</dt><dd>{{ plan.selected_snapshot.utxo_commitment }}</dd>
              <dt *ngIf="plan.assumptions.length" i18n="@@mempool.plan-node.assumed">Assumed</dt><dd *ngFor="let line of plan.assumptions">{{ line }}</dd>
              <dt *ngIf="plan.actions_not_executed.length" i18n="@@mempool.plan-node.still-to-do">Still to do</dt><dd *ngFor="let line of plan.actions_not_executed">{{ line }}</dd>
              <dt *ngIf="plan.rollback_instructions?.length" i18n="@@mempool.plan-node.to-undo">To undo</dt><dd *ngFor="let line of plan.rollback_instructions">{{ line }}</dd>
            </dl>
          </details>
          <p class="note" i18n="@@mempool.plan-node.nothing-was-changed-on-the-node">Nothing was changed on the node.</p>
        </section>
      </div>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 7px; }
    @media (min-width: 480px) { .nav-link { padding-inline: 14px; } }
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 16px; margin-bottom: 16px; padding: 28px 16px; text-align: center; }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; min-width: 180px; }
    details { max-width: clamp(640px, 56.0762vw, 864px); width: 100%; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; justify-content: center; list-style: none; min-height: 44px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); width: 10px; }
    details[open] summary::after { transform: translateY(2px) rotate(-135deg); }
    .fields { align-items: end; display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); padding-top: 8px; text-align: left; }
    label { font-weight: 600; margin: 0; }
    input { margin-top: 6px; min-height: 48px; }
    .answer svg { fill: none; height: 64px; stroke: var(--u-text-muted); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 64px; }
    .answer svg.good { stroke: var(--u-state-proven); }
    .disk { max-width: clamp(480px, 45.7143vw, 672px); width: 100%; }
    .disk p { display: flex; flex-wrap: wrap; font-size: 1.1rem; justify-content: space-between; }
    .bar { background: var(--u-surface-inset); border-radius: 999px; height: 16px; margin-top: 8px; overflow: hidden; }
    .bar i { background: var(--u-brand); border-radius: 999px; display: block; height: 100%; min-width: 8px; }
    .time { font-size: 1.1rem; }
    dl { margin: 0; text-align: left; }
    dt { color: var(--u-text-secondary); font-weight: 400; margin-top: 10px; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .note { color: var(--u-text-secondary); }
  `],
})
export class BootstrapPlannerComponent implements OnInit, OnDestroy {
  space(need: string | number, free: string | number): string { return $localize`:@@mempool.plan-node.space:${need}:need: of ${free}:free: GB free space needed`; }
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    unknown: $localize`:@@mempool.common.unknown:Unknown`,
    yes: $localize`:@@mempool.ark.yes:Yes`,
    no: $localize`:@@mempool.nodes.no:No`,
  };
  private networkSub?: Subscription;
  private request?: Subscription;
  readonly tabs = [
    { name: $localize`:@@mempool.snap-say.t-start:Start`, path: '' }, { name: $localize`:@@mempool.snapshot.snapshots:Snapshots`, path: '/snapshots' }, { name: $localize`:@@mempool.common.check:Check`, path: '/verify' }, { name: $localize`:@@mempool.snap-say.t-plan:Plan`, path: '/planner' }, { name: $localize`:@@mempool.snap-say.t-progress:Progress`, path: '/chainstates' },
  ];
  targetHeight: number | null = null;
  availableDiskGb: number | null = null;
  bandwidthMbps: number | null = null;
  calculating = false;
  plan: NodeBootstrapPlan | null = null;
  rejection: BootstrapPlanRejection | null = null;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  /** Kept for callers and tests that read the failure as text. */
  get failure(): string | null {return this.rejection?.message ?? null;}

  ngOnInit(): void {this.networkSub=this.bootstrapApi.networkChanged$.subscribe(() => this.clear());}
  clear(): void {this.request?.unsubscribe();this.plan=null;this.calculating=false;this.rejection=null;this.cdr.markForCheck();}
  ngOnDestroy(): void {this.clear();this.networkSub?.unsubscribe();}

  gb(bytes: number): string {return (bytes / GIB).toFixed(2);}
  whole(bytes: number): string {return Math.round(bytes / GIB).toLocaleString('en-US');}
  /** Share of the measured free space this would take. */
  get filled(): number {const r = this.plan?.requirements;return r?.free_bytes ? Math.min(100, r.required_bytes / r.free_bytes * 100) : 0;}
  hours(value: number | null): string {
    if (value === null) { return 'not estimated'; }
    return value < 1 ? `${Math.max(1, Math.round(value * 60))} min (assumed)` : `${+value.toFixed(1)} h (assumed)`;
  }

  rejectionTitle(rejection: BootstrapPlanRejection): string {
    switch (rejection.stage) {
      case 'no-compatible-snapshot': return $localize`:@@mempool.snap-say.none-fits:No snapshot fits this node yet`;
      case 'snapshot-not-verified': return $localize`:@@mempool.snap-say.unchecked:The snapshot is not checked yet`;
      case 'insufficient-capacity': return $localize`:@@mempool.snap-say.no-space:Not enough free space`;
      case 'capacity-not-measured': return $localize`:@@mempool.snap-say.space-unknown:Free space is not known`;
      case 'stale-measurement': return $localize`:@@mempool.snap-say.too-old:The last reading is too old`;
      case 'chainstate-not-eligible': return $localize`:@@mempool.snap-say.stage:This node is not at the right stage`;
      case 'node-capability-missing': return $localize`:@@mempool.snap-say.cannot:This node cannot load snapshots`;
      case 'unsupported-version': return $localize`:@@mempool.snap-say.newer:This node needs a newer Bitcoin Core`;
      case 'unsupported-network': return $localize`:@@mempool.snap-say.network:Not possible on this network`;
      case 'node-not-observed': return $localize`:@@mempool.snap-say.silent:The node did not answer`;
      case 'durable-store-unavailable':
      case 'unavailable-node-source': return $localize`:@@mempool.snap-say.off:Not available right now`;
      default: return rejection.httpStatus === 404 ? $localize`:@@mempool.plan-node.not-found:Not found` : rejection.httpStatus && rejection.httpStatus >= 500 ? $localize`:@@mempool.sc-tx.not-available-right-now:Not available right now` : $localize`:@@mempool.plan-node.this-does-not-work:This does not work`;
    }
  }

  private number(value: number | null | undefined): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }

  calculatePlan(): void {
    this.clear();
    this.calculating = true;
    const request: BootstrapPlanRequest = {};
    const height = this.number(this.targetHeight);
    if (height !== undefined) request.target_height = height;
    const disk = this.number(this.availableDiskGb);
    if (disk !== undefined) request.available_disk_gb = disk;
    const bandwidth = this.number(this.bandwidthMbps);
    if (bandwidth !== undefined) request.bandwidth_mbps = bandwidth;

    this.request = this.bootstrapApi
      .generateBootstrapPlan$(request)
      .subscribe({
        next: (res) => {
          if (!this.isMeasuredPlan(res, height)) {
            this.rejection = { stage: null, httpStatus: null, message: 'No measured, feasible, network-bound bootstrap plan was returned.' };
            this.plan = null;
          } else {this.plan = res;}
          this.calculating = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.calculating = false;
          this.plan = null;
          const stage = typeof err?.error?.stage === 'string' ? err.error.stage : null;
          this.rejection = {
            stage,
            httpStatus: typeof err?.status === 'number' ? err.status : null,
            message: err?.error?.error || loadFailureMessage(classifyLoadFailure(err)),
          };
          this.cdr.markForCheck();
        },
      });
  }

  private isMeasuredPlan(res: NodeBootstrapPlan | null | undefined, requestedHeight: number | undefined): res is NodeBootstrapPlan {
    return !!res
      && res.network === this.bootstrapApi.network
      && res.measurement_status === 'measured'
      && res.requirements?.feasible === true
      && !!res.selected_snapshot?.verification_id
      && !!res.measured?.capacity
      && Array.isArray(res.assumptions)
      && Array.isArray(res.actions_not_executed)
      && (requestedHeight === undefined || res.target_height === requestedHeight);
  }
}
