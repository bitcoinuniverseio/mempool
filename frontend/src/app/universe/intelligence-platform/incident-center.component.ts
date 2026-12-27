import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '../page-state/page-state.component';
import { SplitPictureComponent } from './split-picture.component';
import { Subscription, timeout } from 'rxjs';
import { IncidentRecord, IncidentResponse, validIncidentResponse } from './incident-observations';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { IntelligenceApiService } from './intelligence-api.service';
import { StateService } from '@app/services/state.service';

@Component({
  selector: 'app-incident-center',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, SplitPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl splits">
      <h1 i18n="@@mempool.incident.title">Chain incidents</h1>
      <app-split-picture *ngIf="!incidents.length" kind="reorg"></app-split-picture>
      <p class="lead" i18n="@@mempool.incident.lead">Two blocks can arrive at once. One stays, the other is dropped.</p>

      <app-page-state [loading]="loading" [error]="loadError && offWord" (retry)="retry()"></app-page-state>

      <section *ngIf="observed && !incidents.length" class="box none">
        <h2 i18n="@@mempool.incident.none">No incidents recorded</h2>
        <p *ngIf="response as r" i18n="@@mempool.incident.since">Watching since {{ r.coverage.started_at_utc | date:'mediumDate' }}. We can miss some.</p>
      </section>

      <p *ngIf="activeIncidentsCount > 0" class="still" i18n="@@mempool.incident.still">{{ activeIncidentsCount }} still open</p>

      <article *ngFor="let incident of incidents" class="box">
        <h2>{{ name(incident) }}</h2>
        <app-split-picture [kind]="incident.incident_type" [from]="incident.evidence.common_ancestor?.height ?? null" [block]="incident.block_height" [rolledBack]="rolledBack(incident)"></app-split-picture>
        <p *ngIf="rolledBack(incident)" i18n="@@mempool.incident.rolled">The chain rolled back to an earlier block. No replacement branch was seen.</p>
        <ul class="facts">
          <li><b>{{ incident.block_height | number }}</b><span i18n="@@mempool.incident.block">Block</span></li>
          <li *ngIf="incident.reorg_depth !== null"><b>{{ incident.reorg_depth | number }}</b><span i18n="@@mempool.incident.dropped">Blocks dropped</span></li>
          <li><b>{{ incident.detected_at_utc | date:'mediumDate' }}</b><span i18n="@@mempool.incident.seen">Seen</span></li>
          <li><b>{{ incident.status === 'resolved' ? overWord : openWord }}</b><span i18n="@@mempool.incident.state">State</span></li>
        </ul>
        <a class="btn btn-outline-primary" [routerLink]="['/block' | relativeUrl, incident.block_hash]" i18n="@@mempool.incident.open-block">Open the block</a>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <p>{{ incident.title }}. {{ incident.summary }}</p>
          <p *ngIf="incident.technical_postmortem">{{ incident.technical_postmortem }}</p>
          <dl>
            <dt i18n="@@mempool.inc-more.kind">Kind</dt><dd>{{ incident.incident_type }}</dd>
            <dt i18n="@@mempool.time.hash">Block hash</dt><dd>{{ incident.block_hash }}</dd>
            <dt i18n="@@mempool.inc-more.resolved">Resolved</dt><dd>{{ incident.resolved_at_utc || txt.notResolved }}<ng-container *ngIf="incident.duration_seconds !== null">, {{ incident.duration_seconds | number }} s</ng-container></dd>
            <dt i18n="@@mempool.inc-more.seen-by">Seen by</dt><dd>{{ incident.source_ids.join(', ') }}</dd>
            <ng-container *ngFor="let event of incident.timeline"><dt>{{ event.stage }}</dt><dd>{{ event.observed_at_utc }} ({{ event.source_ids.join(', ') }})</dd></ng-container>
            <ng-container *ngFor="let header of incident.evidence.before"><dt i18n="@@mempool.inc-more.before-n">Before, {{ header.height }}</dt><dd>{{ header.hash }}</dd></ng-container>
            <ng-container *ngFor="let header of incident.evidence.after"><dt i18n="@@mempool.inc-more.after-n">After, {{ header.height }}</dt><dd>{{ header.hash }}</dd></ng-container>
          </dl>
        </details>
      </article>

      <details *ngIf="response as r" class="box sources">
        <summary i18n="@@mempool.incident.from">Where this comes from</summary>
        <p>Our own nodes, {{ r.network }}. We can miss some. We did not check which chain is right, or whether anyone spent coins twice.</p>
        <dl>
          <dt i18n="@@mempool.inc-more.watching-since">Watching since</dt><dd>{{ r.coverage.started_at_utc }}</dd>
          <dt i18n="@@mempool.inc-more.last-look">Last look</dt><dd>{{ r.coverage.last_observed_at_utc || unknownWord }}</dd>
          <dt i18n="@@mempool.inc-more.looks">Looks</dt><dd>{{ r.coverage.observation_count | number }}</dd>
          <dt>Profile SHA256</dt><dd>{{ r.profile_sha256 }}</dd>
          <ng-container *ngFor="let source of r.sources"><dt>{{ source.source_id }}</dt><dd>{{ source.status }}, {{ source.observed_at_utc || unknownWord }}<ng-container *ngIf="source.checkpoint as checkpoint">. Checkpoint {{ checkpoint.height }}: {{ checkpoint.hash }}</ng-container></dd></ng-container>
          <ng-container *ngFor="let source of r.profile.sources"><dt>{{ source.source_id }}, {{ source.implementation }}</dt><dd>Host {{ source.independence_id }}. Revision {{ source.source_revision || unknownWord }}. Binary SHA256 {{ source.binary_sha256 }}. Configuration SHA256 {{ source.configuration_sha256 }}. Genesis {{ source.genesis_hash }}. Block one {{ source.block_one_hash }}.<ng-container *ngIf="source.signet_challenge"> Signet challenge {{ source.signet_challenge }}.</ng-container></dd></ng-container>
          <ng-container *ngFor="let gap of r.coverage.gaps"><dt i18n="@@mempool.inc-more.not-watching">Not watching</dt><dd>{{ gap.at_utc }}, {{ gap.reason }}</dd></ng-container>
        </dl>
      </details>
    </div>
  `,
  styles: [`
    .splits { color: var(--u-text-primary); display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 48px; padding-top: 24px; }
    h1 { margin: 0; text-align: center; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .lead { color: var(--u-text-secondary); font-size: 1.1rem; margin: 0 auto; max-width: 440px; text-align: center; }
    .still { font-weight: 700; text-align: center; }
    .box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); justify-items: center; padding: 24px 16px; text-align: center; }
    .facts { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); list-style: none; margin: 0; padding: 0; width: 100%; }
    .facts li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; gap: 2px; padding: 12px 8px; }
    .facts b { font-size: 1.1rem; }
    .facts span { color: var(--u-text-secondary); }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; }
    details { text-align: start; width: 100%; }
    summary { cursor: pointer; min-height: 44px; padding: 10px 0; }
    details.box { display: block; padding: 8px 16px; }
    dl { margin: 12px 0 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
})
export class IncidentCenterComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    notResolved: $localize`:@@mempool.inc-more.not-resolved:Not resolved`,
  };
  incidents: IncidentRecord[] = [];
  response: IncidentResponse | null = null;
  loading = false;
  loadError: string | null = null;
  observed = false;

  private sub?: Subscription;
  private networkSub?: Subscription;
  private revision = 0;
  private destroyed = false;
  private selectedNetwork: string;

  readonly offWord = $localize`:@@mempool.common.off:Not available right now.`;
  readonly unknownWord = $localize`:@@mempool.common.unknown:Unknown`;
  readonly overWord = $localize`:@@mempool.incident.over:Over`;
  readonly openWord = $localize`:@@mempool.incident.open:Still open`;
  private readonly names: Record<IncidentRecord['incident_type'], string> = {
    reorg: $localize`:@@mempool.incident.reorg:A block was replaced`,
    stale_tip: $localize`:@@mempool.incident.quiet:No new block for a while`,
    node_tip_divergence: $localize`:@@mempool.incident.differ:Our nodes saw different blocks`,
  };

  get activeIncidentsCount(): number {
    return this.incidents.filter((i) => i.status !== 'resolved').length;
  }

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    private stateService: StateService = null
  ) {}

  ngOnInit(): void {
    this.selectedNetwork = this.network;
    this.networkSub = this.stateService?.networkChanged$?.subscribe(() => {
      if (this.selectedNetwork === this.network) return;
      this.selectedNetwork = this.network;
      this.load();
    });
    this.load();
  }

  private get network(): string { return this.stateService?.network || this.stateService?.env?.ROOT_NETWORK || 'mainnet'; }

  private load(): void {
    if (this.destroyed) return;
    const revision = ++this.revision, network = this.network;
    this.sub?.unsubscribe();
    this.incidents = [];
    this.response = null;
    this.loadError = null;
    this.observed = false;
    this.loading = true;
    this.sub = this.api.getIncidents$().pipe(timeout(15000)).subscribe({
      next: (res) => {
        if (this.destroyed || revision !== this.revision || network !== this.network) return;
        if (!validIncidentResponse(res, network)) {
          this.response = null;
          this.observed = false;
          this.loadError = 'The selected incident source returned an invalid or incomplete response.';
          this.incidents = [];
        } else {
          this.response = res;
          this.incidents = res.incidents;
          this.observed = true;
        }
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        if (this.destroyed || revision !== this.revision || network !== this.network) return;
        this.incidents = [];
        this.response = null;
        this.observed = false;
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  name(incident: IncidentRecord): string {
    return this.rolledBack(incident) ? $localize`:@@mempool.incident.back:A block was taken back` : this.names[incident.incident_type];
  }
  /** The chain went back to a block it already had, and nothing took the place of the dropped ones. */
  rolledBack(incident: IncidentRecord): boolean {
    return incident.incident_type === 'reorg' && incident.evidence.common_ancestor?.hash === incident.block_hash;
  }

  retry(): void { if (!this.loading) this.load(); }

  ngOnDestroy(): void {
    this.destroyed = true;
    ++this.revision;
    this.sub?.unsubscribe();
    this.networkSub?.unsubscribe();
  }
}
