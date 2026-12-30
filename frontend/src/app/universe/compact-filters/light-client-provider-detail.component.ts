import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterProvider } from './compact-filters.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { LightOffComponent, serverGood, serverSays } from './light-client-look';

@Component({
  selector: 'app-light-client-provider-detail',
  standalone: true,
  imports: [LightOffComponent, PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <a class="back" [routerLink]="'/network/light-client/providers' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg><ng-container i18n="@@mempool.light-one.all-servers">All servers</ng-container></a>
      <app-page-state [loading]="loading" [error]="!off && error" (retry)="load()"></app-page-state>
      <app-light-off *ngIf="off"></app-light-off>
      <article *ngIf="provider">
        <svg class="picture" viewBox="0 0 300 130" aria-hidden="true">
          <path class="wire" d="M70 65h150" /><path class="funnel" d="M126 42h40l-15 20v18l-10 6V62z" />
          <rect x="22" y="22" width="48" height="86" rx="9" /><path d="M40 97h12" /><rect x="220" y="26" width="58" height="34" rx="7" /><rect x="220" y="70" width="58" height="34" rx="7" /><path d="M232 43h16M232 87h16" /><circle cx="266" cy="43" r="3" /><circle cx="266" cy="87" r="3" />
        </svg>
        <h1>{{ place }}</h1>
        <p class="state" [class.good]="good(provider)" [class.wrong]="provider.has_conflicting_headers"><span aria-hidden="true"></span>{{ says(provider) }}</p>
        <dl *ngIf="facts.length"><div *ngFor="let fact of facts"><dt>{{ fact[0] }}</dt><dd>{{ fact[1] }}</dd></div></dl>
        <a class="btn btn-primary" [routerLink]="'/network/light-client/verify' | relativeUrl" i18n="@@mempool.light-one.check-a-filter">Check a filter</a>
      </article>
    </div>
  `,
  styles: [`
    .back { align-items: center; display: inline-flex; font-weight: 600; gap: 6px; min-height: 44px; }
    .back svg { height: 20px; width: 20px; }
    article { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 14px; margin-top: 8px; padding: 32px 16px; text-align: center; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    .picture { color: var(--u-text-muted); max-width: clamp(380px, 36.1905vw, 532px); width: 100%; }
    .wire { stroke: var(--u-brand); }
    .funnel { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    h1 { font-size: clamp(1.3rem, 0.8rem + 1.9vw, 2.6rem); margin: 0; overflow-wrap: anywhere; }
    .state { align-items: center; display: inline-flex; font-size: 1.1rem; gap: 10px; margin: 0; }
    .state span { background: var(--u-state-pending); border-radius: 50%; height: 14px; width: 14px; }
    .state.wrong span { background: var(--u-state-unavailable); }
    .state.good span { background: var(--u-state-proven); }
    dl { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 0; max-width: clamp(720px, 63.0857vw, 972px); width: 100%; }
    @media (max-width: 575px) { dl { grid-template-columns: 1fr 1fr; } dl div:last-child:nth-child(odd) { grid-column: 1 / -1; } }
    dl div { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 14px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-size: 1.2rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    .btn { align-items: center; display: inline-flex; min-height: 48px; }
  `],
})
export class LightClientProviderDetailComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  /** Nobody watches filter servers for us yet, which is not a failed read. */
  off = false;
  readonly good = serverGood;
  readonly says = serverSays;
  provider: CompactFilterProvider | null = null;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private cfApi: CompactFiltersApiService,
    private cdr: ChangeDetectorRef
  ) {}

  get place(): string { return this.provider?.peer_address ?? ''; }
  /** Only what was measured. */
  get facts(): [string, string][] {
    const p = this.provider, list: [string, string][] = [];
    if (p?.filter_tip_height > 0) { list.push([$localize`:@@mempool.light-one.filters-up-to-block:Filters up to block`, p.filter_tip_height.toLocaleString('en-US')]); }
    if (p?.response_latency_ms > 0) { list.push([$localize`:@@mempool.light-one.answers-in:Answers in`, p.response_latency_ms.toLocaleString('en-US') + ' ms']); }
    if (p?.software_version) { list.push([$localize`:@@mempool.light-one.software:Software`, p.software_version.replace(/^\/|\/$/g, '').replace(/^Satoshi:/, 'Bitcoin Core ')]); }
    return list;
  }

  ngOnInit(): void { this.load(); }
  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.off = false;
    const providerId = this.route.snapshot.paramMap.get('providerId') ?? '';
    this.sub = this.cfApi.getProviderById$(providerId).subscribe({
      next: (data) => {
        this.provider = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.off = sourceOff(err);
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
