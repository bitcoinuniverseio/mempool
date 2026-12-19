import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcOracle } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-dlc-oracle-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="mb-2">
          <a [routerLink]="'/contracts/dlc/oracles' | relativeUrl" class="btn btn-sm btn-outline-secondary">
            &larr; Back to Oracles
          </a>
        </div>
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2" *ngIf="oracle">
          <div>
            <h1 class="m-0">{{ oracle.display_name }}</h1>
            <div class="text-muted small font-monospace mt-1 text-break">{{ oracle.oracle_public_key }}</div>
          </div>
          <span class="badge bg-secondary">
            Reported: {{ oracle.health | uppercase }}
          </span>
        </div>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && oracle" class="row g-4">
        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border mb-4">
            <h2 class="h5 mb-3">Identity</h2>
            <dl class="row mb-0">
              <dt class="col-sm-4 text-muted">Public key</dt>
              <dd class="col-sm-8 font-monospace small text-break">{{ oracle.oracle_public_key }}</dd>

              <dt class="col-sm-4 text-muted">URL</dt>
              <dd class="col-sm-8 font-monospace small text-break">{{ oracle.endpoint }}</dd>

              <dt class="col-sm-4 text-muted">Type</dt>
              <dd class="col-sm-8"><span class="badge bg-info text-dark">{{ oracle.endpoint_type }}</span></dd>

              <dt class="col-sm-4 text-muted">Version</dt>
              <dd class="col-sm-8 font-monospace small">{{ oracle.protocol_revision }}</dd>

              <dt class="col-sm-4 text-muted">Source</dt>
              <dd class="col-sm-8 small">{{ oracle.registration_source }}</dd>

              <dt class="col-sm-4 text-muted">First seen</dt>
              <dd class="col-sm-8 small">{{ oracle.first_observed_at }}</dd>

              <dt class="col-sm-4 text-muted">Last seen</dt>
              <dd class="col-sm-8 small">{{ oracle.last_success_at }}</dd>
            </dl>
          </div>

          <div class="card p-4 bg-body-tertiary border">
            <h2 class="h5 mb-3">Status</h2>
            <div class="alert alert-secondary">
              <div class="fw-bold" *ngIf="oracle.coverage.conflicts_detected === 0">No conflicts listed in this response</div>
              <div class="fw-bold" *ngIf="oracle.coverage.conflicts_detected > 0">Equivocation Conflict Recorded</div>
              <p class="small m-0 mt-1">
                Registry counts do not establish complete coverage or independently verify nonce reuse. Use signed artifacts for bounded cryptographic verification.
              </p>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Activity</h2>
            <div class="p-3 border rounded bg-body mb-3">
              <div class="text-muted small">Announcements</div>
              <div class="fs-4 fw-bold">{{ oracle.coverage.total_announcements }}</div>
            </div>
            <div class="p-3 border rounded bg-body mb-3">
              <div class="text-muted small">Results</div>
              <div class="fs-4 fw-bold">{{ oracle.coverage.total_attestations }}</div>
            </div>
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Conflicts</div>
              <div class="fs-4 fw-bold" >
                {{ oracle.coverage.conflicts_detected }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class DlcOracleDetailComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  oracle: DlcOracle | null = null;
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private dlcApi: DlcApiService,
    private cdr: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void {
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.oracle=null;this.error=null;this.loading=false;
      const id=params.get('oracleId');
      if(!id){this.error='No ID in this link.';this.cdr.markForCheck();return;}
      this.loading=true;this.cdr.markForCheck();
      this.request=this.dlcApi.getOracleById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.oracle_id!==id){this.error='Not available right now.';}
        else this.oracle=data;
        this.cdr.markForCheck();
      },error:err=>{this.loading=false;this.error='Not available right now.';this.cdr.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.oracle=null;this.loading=false;}
}
