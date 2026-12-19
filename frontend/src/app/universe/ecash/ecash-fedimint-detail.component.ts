import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { EcashApiService, FedimintFederation } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-ecash-fedimint-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="d-flex align-items-center gap-2 mb-2">
          <a [routerLink]="'/ecash/fedimint' | relativeUrl" class="btn btn-sm btn-outline-secondary">
            &larr; Fedimint
          </a>
        </div>
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Fedimint group</h1>
          <span class="badge bg-secondary" *ngIf="federation">
            Epoch {{ federation.current_epoch | number }}
          </span>
        </div>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        Not available right now.
      </div>

      <div *ngIf="!loading && federation" class="content-body">
        <!-- Federation Overview Card -->
        <div class="card p-4 mb-4 bg-body-tertiary border">
          <div class="row g-3">
            <div class="col-12 col-md-6">
              <div class="text-muted small">Name</div>
              <div class="h4 text-primary">{{ federation.name }}</div>
            </div>
            <div class="col-12 col-md-6">
              <div class="text-muted small">Signers needed</div>
              <div class="h4">{{ federation.threshold }} of {{ federation.guardians_count }} guardians</div>
            </div>
          </div>
        </div>

        <!-- Consensus Modules -->
        <div class="row g-4 mb-4">
          <div class="col-12 col-md-6">
            <div class="card p-4 h-100 bg-body-tertiary border">
              <h2 class="h5 mb-3">Modules</h2>
              <ul class="list-group list-group-flush bg-transparent">
                <li *ngFor="let mod of federation.modules" class="list-group-item bg-transparent d-flex justify-content-between px-0">
                  <span class="fw-semibold">{{ mod | uppercase }}</span>
                        </li>
              </ul>
            </div>
          </div>

          <div class="col-12 col-md-6">
            <div class="card p-4 h-100 bg-body-tertiary border">
              <h2 class="h5 mb-3">Status</h2>
              <ul class="list-group list-group-flush bg-transparent">
                <li class="list-group-item bg-transparent d-flex justify-content-between px-0">
                  <span class="text-muted">Epoch</span>
                  <span class="fw-semibold">{{ federation.current_epoch | number }}</span>
                </li>
                <li class="list-group-item bg-transparent d-flex justify-content-between px-0">
                  <span class="text-muted">Updated</span>
                  <span class="small text-muted">{{ federation.last_epoch_at | date:'medium' }}</span>
                </li>
                <li class="list-group-item bg-transparent d-flex justify-content-between px-0">
                  <span class="text-muted">Group ID</span>
                  <code class="small">{{ federation.federation_id }}</code>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <!-- Sample Invite Code -->
        <div *ngIf="federation.invite_code_sample" class="card p-4 bg-body-tertiary border">
          <h2 class="h5 mb-2">Sample invite</h2>
          <code class="p-3 bg-body rounded text-break font-monospace small mb-2 d-block">
            {{ federation.invite_code_sample }}
          </code>
          <div class="d-flex justify-content-between align-items-center">
            <span class="small text-muted">Check it in your browser.</span>
            <a [routerLink]="'/ecash/inspect' | relativeUrl" class="btn btn-sm btn-outline-primary">
              Check invite
            </a>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class EcashFedimintDetailComponent implements OnInit, OnDestroy {
  federation: FedimintFederation | null = null;
  loading = true;
  error: string | null = null;
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: EcashApiService,
    private cd: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void {
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.federation=null;this.error=null;this.loading=false;
      const id=params.get('federationId');
      if(!id){this.error='Missing requested identifier.';this.cd.markForCheck();return;}
      this.loading=true;this.cd.markForCheck();
      this.request=this.api.getFedimintFederationById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.federation_id!==id){this.error='Response does not match the requested identifier.';}
        else this.federation=data;
        this.cd.markForCheck();
      },error:err=>{this.loading=false;this.error=err?.error?.error||'Source unavailable; no observation established.';this.cd.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.federation=null;this.loading=false;}
}
