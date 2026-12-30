import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { LightningEmptyComponent, LightningHeadComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-lightning-resilience-onion',
  standalone: true,
  imports: [CommonModule, PageStateComponent, LightningHeadComponent, LightningEmptyComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Lightning messages" i18n-title="@@mempool.jam-msg.lightning-messages"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="loadError" (retry)="load()"></app-page-state>
      <ng-container *ngIf="overview">
        <app-lightning-empty *ngIf="!facts.length" title="No message readings yet" i18n-title="@@mempool.jam-msg.no-message-readings-yet"></app-lightning-empty>
        <dl *ngIf="facts.length"><div *ngFor="let fact of facts"><dt>{{ fact[0] }}</dt><dd>{{ fact[1] }}</dd></div></dl>
      </ng-container>
    </div>
  `,
  styles: [`
    dl { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin: 0; }
    dl div { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 16px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-size: 1.75rem; font-weight: 700; margin: 0; }
  `],
})
export class LightningResilienceOnionComponent implements OnInit, OnDestroy {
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
  /** Only what was measured. */
  get facts(): [string, string][] {
    const queue = this.overview?.onion_queue ?? {}, list: [string, string][] = [];
    const add = (name: string, value: unknown, unit = ''): void => { if (typeof value === 'number') { list.push([name, value.toLocaleString('en-US') + unit]); } };
    add($localize`:@@mempool.jam-msg.waiting:Waiting`, queue.total_queue_depth); add($localize`:@@mempool.jam-msg.queue-full:Queue full`, queue.queue_utilization_pct, '%'); add($localize`:@@mempool.jam-msg.handled-per-second:Handled per second`, queue.processing_rate_msgs_per_sec); add($localize`:@@mempool.jam-msg.dropped:Dropped`, queue.dropped_msgs_rate_pct, '%');
    if (typeof queue.rate_limit_active === 'boolean') { list.push([$localize`:@@mempool.jam-msg.limit:Limit`, queue.rate_limit_active ? $localize`:@@mempool.watch.on:On` : $localize`:@@mempool.watch.off:Off`]); }
    return list;
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
