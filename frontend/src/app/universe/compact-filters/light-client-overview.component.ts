import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { CompactFiltersApiService, CompactFilterOverview } from './compact-filters.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-light-client-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1>Light wallets</h1>
      <nav class="nav nav-pills" aria-label="Light wallet pages">
        <a class="nav-link active" aria-current="page" [routerLink]="'/network/light-client' | relativeUrl">Start</a>
        <a class="nav-link" [routerLink]="'/network/light-client/providers' | relativeUrl">Servers</a>
        <a class="nav-link" [routerLink]="'/network/light-client/filters' | relativeUrl">Filters</a>
        <a class="nav-link" [routerLink]="'/network/light-client/verify' | relativeUrl">Headers</a>
        <a class="nav-link" [routerLink]="'/network/light-client/scan' | relativeUrl">Scan</a>
        <a class="nav-link" [routerLink]="'/network/light-client/privacy' | relativeUrl">Privacy</a>
      </nav>

      <section class="how">
        <svg class="picture" viewBox="0 0 360 170" role="img" aria-label="Bitcoin blocks pass through a filter. Your phone keeps only your own payment.">
          <g class="blocks"><rect x="12" y="18" width="34" height="34" rx="6" /><rect x="12" y="68" width="34" height="34" rx="6" /><rect x="12" y="118" width="34" height="34" rx="6" /><rect x="62" y="18" width="34" height="34" rx="6" /><rect class="mine" x="62" y="68" width="34" height="34" rx="6" /><rect x="62" y="118" width="34" height="34" rx="6" /></g>
          <path class="wire" d="M110 85h34M232 85h32M256 77l8 8-8 8" /><path class="funnel" d="M150 44h76l-28 38v36l-20 12V82z" />
          <rect x="280" y="20" width="66" height="130" rx="12" /><path d="M304 138h18" /><rect class="mine" x="296" y="64" width="34" height="34" rx="6" />
        </svg>
        <h2>Your phone finds your payments itself</h2>
        <p>No server learns which addresses are yours.</p>
        <a class="btn btn-primary" [routerLink]="'/network/light-client/scan' | relativeUrl">Check an address privately</a>
        <div class="used"><span>Used by</span>
          <a href="https://wasabiwallet.io" target="_blank" rel="noopener noreferrer"><img src="/resources/universe/brands/wasabi.png" alt="" width="36" height="36">Wasabi</a>
          <a href="https://github.com/lightninglabs/neutrino" target="_blank" rel="noopener noreferrer"><span class="tile"><img src="/resources/universe/brands/lightninglabs.png" alt="" width="36" height="36"></span>Neutrino</a>
        </div>
      </section>

      <ng-container *ngIf="loading || error || overview?.recent_providers?.length">
        <div class="top"><h2>Filter servers</h2><a [routerLink]="'/network/light-client/providers' | relativeUrl">See all</a></div>
        <app-page-state [loading]="loading" [error]="error" (retry)="load()"></app-page-state>
          <ul>
          <li *ngFor="let p of overview?.recent_providers ?? []"><a [routerLink]="['/network/light-client/provider' | relativeUrl, p.provider_id]">
            <svg viewBox="0 0 24 24" aria-hidden="true" [class.good]="p.actual_filter_serving_verified"><circle cx="12" cy="12" r="10" /><path [attr.d]="p.actual_filter_serving_verified ? 'm7.500 12.500 3 3 6-7' : 'M8 12h8'" /></svg>
            <span><b>{{ p.address }}</b>{{ p.actual_filter_serving_verified ? 'Checked' : 'Not checked yet' }}<ng-container *ngIf="p.latency_ms > 0"> · {{ p.latency_ms | number }} ms</ng-container></span>
          </a></li>
        </ul>
      </ng-container>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    .how { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 14px; padding: 28px 16px; text-align: center; }
    .how p { color: var(--u-text-secondary); font-size: 1.1rem; margin: 0; }
    .picture { color: var(--u-text-muted); max-width: 520px; width: 100%; }
    .picture .mine { fill: #f7931a; stroke: #f7931a; }
    .wire { stroke: var(--u-brand); }
    .funnel { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .btn { align-items: center; display: inline-flex; min-height: 48px; padding-inline: 24px; }
    .used { align-items: center; color: var(--u-text-secondary); display: flex; flex-wrap: wrap; gap: 4px 18px; justify-content: center; }
    .used a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; gap: 10px; min-height: 48px; }
    .used img { border-radius: 9px; }
    .tile { background: #fff; border-radius: 9px; box-shadow: 0 0 0 1px var(--u-border); display: inline-flex; overflow: hidden; }
    .tile img { border-radius: 0; transform: scale(1.700); }
    .top { align-items: center; display: flex; justify-content: space-between; margin: 32px 0 12px; }
    .top a { align-items: center; display: inline-flex; font-weight: 600; min-height: 44px; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 0; padding: 0; }
    li a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 14px; min-height: 76px; padding: 14px 16px; text-decoration: none; }
    li a:hover { border-color: var(--u-brand); }
    li span { min-width: 0; }
    li b { display: block; font-size: 1.1rem; overflow-wrap: anywhere; }
    li svg { flex: none; height: 40px; stroke: var(--u-text-muted); stroke-width: 2; width: 40px; }
    li svg.good { stroke: var(--u-state-proven); }
  `],
})
export class LightClientOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: CompactFilterOverview | null = null;
  private sub?: Subscription;

  constructor(
    private cfApi: CompactFiltersApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }
  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.cfApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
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
