import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterProvider } from './compact-filters.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-light-client-providers',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1>Filter servers</h1>
      <nav class="nav nav-pills" aria-label="Light wallet pages">
        <a class="nav-link" [routerLink]="'/network/light-client' | relativeUrl">Start</a>
        <a class="nav-link active" aria-current="page" [routerLink]="'/network/light-client/providers' | relativeUrl">Servers</a>
        <a class="nav-link" [routerLink]="'/network/light-client/filters' | relativeUrl">Filters</a>
        <a class="nav-link" [routerLink]="'/network/light-client/verify' | relativeUrl">Headers</a>
        <a class="nav-link" [routerLink]="'/network/light-client/scan' | relativeUrl">Scan</a>
        <a class="nav-link" [routerLink]="'/network/light-client/privacy' | relativeUrl">Privacy</a>
      </nav>
      <app-page-state [loading]="loading" [error]="error" (retry)="load()"></app-page-state>
      <ng-container *ngIf="!loading && !error">
        <p *ngIf="!providers.length">No servers yet.</p>
          <ul>
          <li *ngFor="let p of providers"><a [routerLink]="['/network/light-client/provider' | relativeUrl, p.provider_id]">
            <svg viewBox="0 0 24 24" aria-hidden="true" [class.good]="p.actual_filter_serving_verified"><circle cx="12" cy="12" r="10" /><path [attr.d]="p.actual_filter_serving_verified ? 'm7.500 12.500 3 3 6-7' : 'M8 12h8'" /></svg>
            <span><b>{{ p.address }}</b>{{ p.actual_filter_serving_verified ? 'Checked' : 'Not checked yet' }}<ng-container *ngIf="p.latency_ms > 0"> · {{ p.latency_ms | number }} ms</ng-container></span>
          </a></li>
        </ul>
      </ng-container>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); }
    p { font-size: 1.1rem; padding: 32px 0; text-align: center; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 0; padding: 0; }
    li a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 14px; min-height: 76px; padding: 14px 16px; text-decoration: none; }
    li a:hover { border-color: var(--u-brand); }
    li span { min-width: 0; }
    li b { display: block; font-size: 1.1rem; overflow-wrap: anywhere; }
    li svg { flex: none; height: 40px; stroke: var(--u-text-muted); stroke-width: 2; width: 40px; }
    li svg.good { stroke: var(--u-state-proven); }
  `],
})
export class LightClientProvidersComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  providers: CompactFilterProvider[] = [];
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
    this.sub = this.cfApi.getProviders$().subscribe({
      next: (data) => {
        this.providers = data ?? [];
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
