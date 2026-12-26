import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { ChannelRowsComponent, LightningEmptyComponent, LightningHeadComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-lightning-resilience-overview',
  standalone: true,
  imports: [CommonModule, PageStateComponent, LightningHeadComponent, LightningEmptyComponent, ChannelRowsComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head></app-lightning-head>
      <app-page-state [loading]="loading" [error]="loadError" (retry)="load()"></app-page-state>
      <ng-container *ngIf="overview">
        <app-lightning-empty *ngIf="!overview.total_channels_monitored"></app-lightning-empty>
        <ng-container *ngIf="overview.total_channels_monitored">
          <dl>
            <div><dt>Channels</dt><dd>{{ overview.total_channels_monitored | number }}</dd></div>
            <div *ngIf="overview.average_slot_utilization_pct !== null"><dt>Slots taken</dt><dd>{{ overview.average_slot_utilization_pct | number:'1.0-1' }}%</dd></div>
            <div *ngIf="overview.source?.observed_at_utc as seen"><dt>Seen</dt><dd>{{ seen | date:'MMM d, HH:mm' }}</dd></div>
          </dl>
          <h2>Busiest channels</h2>
          <app-channel-rows [channels]="overview.top_congested_channels"></app-channel-rows>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [`
    dl { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); margin: 0 0 24px; }
    dl div { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 16px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-size: 1.75rem; font-weight: 700; margin: 0; }
    h2 { font-size: 1.35rem; font-weight: 700; }
  `],
})
export class LightningResilienceOverviewComponent implements OnInit, OnDestroy {
  overview: any = null;
  loadError: string | null = null;
  loading = false;
  private subscription?: Subscription;
  constructor(@Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.subscription?.unsubscribe();
    this.subscription = this.api.watch$<any>(() => this.api.getOverview$(), null).subscribe(state => {
      this.overview = state.value; this.loadError = state.error; this.loading = state.loading; this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
