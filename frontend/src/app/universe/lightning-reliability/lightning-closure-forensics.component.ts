import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LightningReliabilityApiService, LightningClosureForensics } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-lightning-closure-forensics',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="d-flex align-items-center gap-2 mb-2">
          <a [routerLink]="'/lightning/reliability' | relativeUrl" class="btn btn-sm btn-outline-secondary">
            &larr; Back
          </a>
        </div>
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Channel closing</h1>
          <span class="badge" [ngClass]="{
            'bg-success': forensics?.closure_type === 'cooperative',
            'bg-warning': forensics?.closure_type === 'unilateral',
            'bg-danger': forensics?.closure_type === 'penalty_breach'
          }" *ngIf="forensics">
            {{ forensics.closure_type | titlecase }}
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

      <div *ngIf="!loading && forensics" class="content-body">
        <!-- Closure Summary -->
        <div class="card p-4 mb-4 bg-body-tertiary border">
          <div class="row g-3">
            <div class="col-12 col-md-8">
              <div class="text-muted small">Closing transaction</div>
              <div class="h5 text-primary font-monospace text-break">{{ forensics.closure_txid }}</div>
            </div>
            <div class="col-12 col-md-4">
              <div class="text-muted small">Channel ID</div>
              <div class="h5 font-monospace">{{ forensics.channel_id }}</div>
            </div>
          </div>
        </div>

        <!-- Forensics Cards -->
        <div class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Paid out</div>
              <div class="h4 my-1 text-success">{{ forensics.reclaimed_balance_sats | number }} sats</div>
              <div class="small text-muted">Settled right away</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Waiting</div>
              <div class="h4 my-1 text-warning">{{ forensics.contested_balance_sats | number }} sats</div>
              <div class="small text-muted">Locked by a time delay</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Payments swept</div>
              <div class="h4 my-1 text-secondary">{{ forensics.swept_htlcs_count }}</div>
              <div class="small text-muted">Payments in flight at close</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Status</div>
              <div class="h4 my-1 text-info">{{ forensics.settlement_status | titlecase }}</div>
              <div class="small text-muted">{{ forensics.timelock_delay_blocks }} block wait</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LightningClosureForensicsComponent implements OnInit, OnDestroy {
  forensics: LightningClosureForensics | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.route.paramMap.subscribe(params => {
        const txid = params.get('txid');
        if (txid) {
          this.fetchForensics(txid);
        }
      })
    );
  }

  private fetchForensics(txid: string): void {
    this.loading = true;
    this.sub.add(
      this.api.getClosureForensics$(txid).subscribe({
        next: data => {
          this.forensics = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = 'Not available right now.';
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
