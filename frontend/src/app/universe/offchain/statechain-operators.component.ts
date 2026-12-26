import { PublicManifestComponent } from './public-manifest.component';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OffchainApiService, OffchainOperator } from './offchain.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OFFCHAIN_STYLES, OffchainHeadComponent, OffchainPictureComponent } from './offchain-look';

@Component({
  selector: 'app-statechain-operators',
  standalone: true,
  imports: [PageStateComponent, PublicManifestComponent, OffchainHeadComponent, OffchainPictureComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-offchain-head heading="Statechain"></app-offchain-head>
      <section class="panel"><app-offchain-picture kind="statechain"></app-offchain-picture><h2>The coin stays. The key moves.</h2><p>A service helps, and must forget the old key.</p><a class="btn btn-primary" [routerLink]="'/offchain/statechains/verify' | relativeUrl">Check a transfer</a></section>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <p *ngIf="!loading && (error || !operators.length)" class="none" role="status">We do not list any service yet.</p>
      <ul class="people" *ngIf="operators.length">
        <li *ngFor="let op of operators"><h2>{{ op.display_name }}</h2><p>{{ op.endpoint }}</p><a [routerLink]="['/offchain/statechains/operator' | relativeUrl, op.operator_id]">Details<span class="visually-hidden"> of {{ op.display_name }}</span></a></li>
      </ul>
      <details class="panel"><summary>Check a service's file</summary><app-public-manifest></app-public-manifest></details>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    .none { margin: 8px 0 24px; text-align: center; }
    details.panel { display: block; padding: 8px 16px; }
  `],
})
export class StatechainOperatorsComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  operators: OffchainOperator[] = [];
  private sub?: Subscription;

  constructor(
    private offchainApi: OffchainApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.offchainApi.getOperators$('mercury_statechain').subscribe({
      next: (data) => {
        this.operators = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
