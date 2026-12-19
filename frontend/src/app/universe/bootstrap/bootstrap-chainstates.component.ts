import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, timer, of } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import {
  BootstrapApiService,
  NodeChainstateObservation,
} from './bootstrap.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-bootstrap-chainstates',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div
          class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2"
        >
          <h1 class="m-0">Node sync progress</h1>
          <span class="badge bg-secondary" *ngIf="nodes.length > 0">
            {{ nodes.length }} nodes
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Nodes that started from a snapshot and are checking history behind it.
        </p>

        <nav
          class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle"
        >
          <a class="nav-link" [routerLink]="'/node/bootstrap' | relativeUrl"
            >Overview</a
          >
          <a
            class="nav-link"
            [routerLink]="'/node/bootstrap/snapshots' | relativeUrl"
            >Snapshots</a
          >
          <a
            class="nav-link"
            [routerLink]="'/node/bootstrap/verify' | relativeUrl"
            >Check</a
          >
          <a
            class="nav-link"
            [routerLink]="'/node/bootstrap/planner' | relativeUrl"
            >Plan</a
          >
          <a
            class="nav-link active"
            [routerLink]="'/node/bootstrap/chainstates' | relativeUrl"
            >Sync</a
          >
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && nodes.length > 0" class="row g-4">
        <div *ngFor="let n of nodes" class="col-12 col-lg-6">
          <div class="card p-4 h-100 bg-body-tertiary border">
            <div
              class="d-flex justify-content-between align-items-start gap-2 mb-2"
            >
              <div>
                <h2 class="h5 mt-1 mb-1 font-monospace">{{ n.node_id }}</h2>
                <div class="small text-muted font-monospace">
                  {{ n.client_version }}
                </div>
              </div>
              <span
                class="badge"
                [ngClass]="
                  n.current_phase === 'fully_validated'
                    ? 'bg-success'
                    : 'bg-info text-dark'
                "
              >
                {{ n.current_phase }}
              </span>
            </div>

            <p class="small text-muted">
              Observed: {{ n.observed_at | date: 'medium' }}
            </p>
            <div class="my-3">
              <div class="d-flex justify-content-between small text-muted mb-1">
                <span>Sync progress</span>
                <span class="fw-bold font-monospace"
                  >{{ n.sync_percent.toFixed(1) }}%</span
                >
              </div>
              <div class="progress" style="height: 10px;">
                <div
                  class="progress-bar progress-bar-striped progress-bar-animated"
                  [style.width.%]="n.sync_percent"
                ></div>
              </div>
            </div>

            <div class="row g-2 mb-3">
              <div class="col-6">
                <div class="p-2 border rounded bg-body">
                  <div class="text-muted small">History checked to</div>
                  <div class="fw-bold font-monospace">
                    {{
                      n.background_ibd_height === null
                        ? 'Not active'
                        : '#' + n.background_ibd_height
                    }}
                  </div>
                </div>
              </div>
              <div class="col-6">
                <div class="p-2 border rounded bg-body">
                  <div class="text-muted small">Tip</div>
                  <div class="fw-bold font-monospace">#{{ n.tip_height }}</div>
                </div>
              </div>
            </div>

            <div class="p-2 border rounded bg-body mb-3">
              <div class="text-muted small">
                Time to finish
              </div>
              <div class="small font-monospace fw-bold">Not measured</div>
            </div>

            
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .nav-link {
        color: inherit;
        padding: 0.4rem 0.8rem;
        border-radius: 0.375rem;
      }
      .nav-link.active {
        background-color: var(--u-brand);
        color: var(--u-brand-contrast);
      }
    `,
  ],
})
export class BootstrapChainstatesComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  nodes: NodeChainstateObservation[] = [];
  private sub?: Subscription;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.bootstrapApi.networkChanged$
      .pipe(
        switchMap(() => {
          this.nodes = [];
          this.loading = true;
          this.error = null;
          this.cdr.markForCheck();
          return timer(0, 15000).pipe(
            switchMap(() =>
              this.bootstrapApi.getNodeChainstates$().pipe(
                catchError((err) => {
                  this.nodes = [];
                  this.error =
                    'Not available right now.';
                  return of(null);
                })
              )
            )
          );
        })
      )
      .subscribe({
        next: (data) => {
          this.nodes = data || [];
          if (data) this.error = null;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.error = 'Not available right now.';
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
