import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { ChannelRowsComponent, LightningEmptyComponent, LightningHeadComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-lightning-resilience-htlcs',
  standalone: true,
  imports: [CommonModule, PageStateComponent, LightningHeadComponent, LightningEmptyComponent, ChannelRowsComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Payment slots" i18n-title="@@mempool.jam-slots.payment-slots"></app-lightning-head>
      <app-page-state [loading]="loading"></app-page-state>
      <app-lightning-empty *ngIf="!loading && !channels.length"></app-lightning-empty>
      <app-channel-rows *ngIf="channels.length" [channels]="channels"></app-channel-rows>
    </div>
  `,
})
export class LightningResilienceHtlcsComponent implements OnInit, OnDestroy {
  channels: any[] = [];
  loadError: string | null = null;
  loading = false;
  private subscription?: Subscription;
  constructor(@Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.subscription?.unsubscribe();
    this.subscription = this.api.watch$<any[]>(() => this.api.getChannels$(), []).subscribe(state => {
      this.channels = state.value; this.loadError = state.error; this.loading = state.loading; this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
