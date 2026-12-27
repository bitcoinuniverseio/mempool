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
          <h2 i18n="@@mempool.sc-service.we-have-not-checked-this-service">We have not checked this service</h2><p i18n="@@mempool.sc-service.keep-your-backup-file-and-check-ev">Keep your backup file, and check every transfer.</p>
          <a class="btn btn-primary" [routerLink]="'/offchain/statechains/verify' | relativeUrl" i18n="@@mempool.off-home.check-a-transfer">Check a transfer</a>
          <p i18n="@@mempool.sc-service.we-do-not-know-its-fee-or-limits-a">We do not know its fee or limits. Ask before you send coins.</p>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl>
            <dt i18n="@@mempool.sc-service.web-address">Web address</dt><dd>{{ endpoint('clearnet') }}</dd><dt i18n="@@mempool.sc-service.onion-address">Onion address</dt><dd>{{ endpoint('tor_onion') }}</dd>
            <dt i18n="@@mempool.sc-service.versions">Versions</dt><dd>{{ supportedVersions() }}</dd><dt i18n="@@mempool.payjoin-relay.key">Key</dt><dd>{{ operator.operator_public_key }}</dd>
          </dl></details>
        </section>
      </ng-container>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0 0 24px; overflow-wrap: anywhere; text-align: center; }
    .up a { align-items: center; color: var(--u-text-primary); display: inline-flex; min-height: 44px; }
    dl { margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 8px; overflow-wrap: anywhere; }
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
    return typeof value === 'string' && value.trim() ? value : $localize`:@@mempool.sc-service.not-reported:Not reported`;
  }

  supportedVersions(): string {
    const versions = this.operator?.supported_versions;
    return Array.isArray(versions) && versions.length > 0
      && versions.every(version => typeof version === 'string' && version.trim())
      ? versions.join(', ') : $localize`:@@mempool.sc-service.not-reported:Not reported`;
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
