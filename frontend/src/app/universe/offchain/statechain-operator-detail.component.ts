import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OffchainApiService, OffchainOperatorDetail } from './offchain.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OFFCHAIN_STYLES } from './offchain-look';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-statechain-operator-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <p class="up"><a [routerLink]="'/offchain/statechains' | relativeUrl">Statechain</a></p>
      <app-page-state [loading]="loading" [error]="error" (retry)="load()"></app-page-state>
      <ng-container *ngIf="!loading && operator">
        <h1>{{ operator.display_name }}</h1>
        <section class="panel">
          <h2>We have not checked this service</h2><p>Keep your backup file, and check every transfer.</p>
          <a class="btn btn-primary" [routerLink]="'/offchain/statechains/verify' | relativeUrl">Check a transfer</a>
          <dl class="terms"><div class="p-3"><dt>Fee</dt><dd>Not reported</dd></div><div class="p-3"><dt>Min deposit</dt><dd>Not reported</dd></div><div class="p-3"><dt>Max deposit</dt><dd>Not reported</dd></div></dl>
          <details><summary>Details</summary><dl>
            <dt>Web address</dt><dd>{{ endpoint('clearnet') }}</dd><dt>Onion address</dt><dd>{{ endpoint('tor_onion') }}</dd>
            <dt>Versions</dt><dd>{{ supportedVersions() }}</dd><dt>Key</dt><dd>{{ operator.operator_public_key }}</dd>
          </dl></details>
        </section>
      </ng-container>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); font-weight: 700; margin: 0 0 24px; overflow-wrap: anywhere; text-align: center; }
    .up a { align-items: center; color: var(--u-text-primary); display: inline-flex; min-height: 44px; }
    dl { margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 8px; overflow-wrap: anywhere; }
    .terms { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); width: 100%; }
    .terms div { background: var(--u-surface-inset); border-radius: var(--u-radius-md); }
    .terms dd { font-weight: 700; margin: 0; }
  `],
})
export class StatechainOperatorDetailComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  operator: OffchainOperatorDetail | null = null;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private offchainApi: OffchainApiService,
    private cdr: ChangeDetectorRef
  ) {}

  endpoint(kind: 'clearnet' | 'tor_onion'): string {
    const value = this.operator?.endpoints?.[kind];
    return typeof value === 'string' && value.trim() ? value : 'Not reported';
  }

  supportedVersions(): string {
    const versions = this.operator?.supported_versions;
    return Array.isArray(versions) && versions.length > 0
      && versions.every(version => typeof version === 'string' && version.trim())
      ? versions.join(', ') : 'Not reported';
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    const operatorId = this.route.snapshot.paramMap.get('operatorId') || 'sc-mercury-alpha';
    this.sub = this.offchainApi.getOperatorById$(operatorId).subscribe({
      next: (data) => {
        this.operator = data;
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
