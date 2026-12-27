import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterProvider } from './compact-filters.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { LightHeadComponent, LightOffComponent, serverGood, serverSays } from './light-client-look';

@Component({
  selector: 'app-light-client-providers',
  standalone: true,
  imports: [LightHeadComponent, LightOffComponent, PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-light-head heading="Filter servers" i18n-heading="@@mempool.light.filter-servers"></app-light-head>
      <app-page-state [loading]="loading" [error]="!off && error" (retry)="load()"></app-page-state>
      <app-light-off *ngIf="off"></app-light-off>
      <ng-container *ngIf="!loading && !error">
        <p *ngIf="!providers.length" i18n="@@mempool.light-srv.no-servers-yet">No servers yet.</p>
          <ul>
          <li *ngFor="let p of providers"><a [routerLink]="['/network/light-client/provider' | relativeUrl, p.provider_id]">
            <svg viewBox="0 0 24 24" aria-hidden="true" [class.good]="good(p)" [class.wrong]="p.has_conflicting_headers"><circle cx="12" cy="12" r="10" /><path [attr.d]="good(p) ? 'm7.500 12.500 3 3 6-7' : p.has_conflicting_headers ? 'm9 9 6 6M15 9l-6 6' : 'M8 12h8'" /></svg>
            <span><b>{{ p.peer_address }}</b>{{ says(p) }}<ng-container *ngIf="p.response_latency_ms > 0"> · {{ p.response_latency_ms | number }} ms</ng-container></span>
          </a></li>
        </ul>
      </ng-container>
    </div>
  `,
  styles: [`
    p { font-size: 1.1rem; padding: 32px 0; text-align: center; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 0; padding: 0; }
    ul > li:only-child { grid-column: 1 / -1; justify-self: center; width: min(100%, 480px); }
    li:only-child { grid-column: 1 / -1; justify-self: center; width: min(100%, 480px); }
    li a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 14px; min-height: 76px; padding: 14px 16px; text-decoration: none; }
    li a:hover { border-color: var(--u-brand); }
    li span { min-width: 0; }
    li b { display: block; font-size: 1.1rem; overflow-wrap: anywhere; }
    li svg { flex: none; height: 40px; stroke: var(--u-text-muted); stroke-width: 2; width: 40px; }
    li svg.wrong { stroke: var(--u-state-unavailable); }
    li svg.good { stroke: var(--u-state-proven); }
  `],
})
export class LightClientProvidersComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  /** Nobody watches filter servers for us yet, which is not a failed read. */
  off = false;
  readonly good = serverGood;
  readonly says = serverSays;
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
    this.off = false;
    this.sub = this.cfApi.getProviders$().subscribe({
      next: (data) => {
        this.providers = data ?? [];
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
