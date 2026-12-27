import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { LightningHeadComponent, SlotGridComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-lightning-resilience-channel-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, LightningHeadComponent, SlotGridComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Channel" i18n-title="@@mempool.ln-chan.channel"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="loadError" (retry)="load()"></app-page-state>
      <article *ngIf="channel">
        <div class="ends">
          <a [routerLink]="['/lightning/resilience/node' | relativeUrl, channel.node1_pubkey]"><b i18n="@@mempool.jam-chan.our-node">Our node</b><span>{{ short(channel.node1_pubkey) }}</span></a>
          <strong>{{ channel.capacity_sats | number }} sats<small>{{ channel.short_channel_id }}</small></strong>
          <a [routerLink]="['/lightning/resilience/node' | relativeUrl, channel.node2_pubkey]"><b i18n="@@mempool.jam-chan.other-node">Other node</b><span>{{ short(channel.node2_pubkey) }}</span></a>
        </div>
        <div class="ways">
          <section *ngFor="let way of ways">
            <h2>{{ way.name }}</h2>
            <app-slot-grid *ngIf="way.side?.slot_capacity" [used]="way.side.slots_in_use" [total]="way.side.slot_capacity"></app-slot-grid>
            <p>{{ way.side?.slots_in_use | number }}<ng-container *ngIf="way.side?.slot_capacity" i18n="@@mempool.jam-chan.of-n"> of {{ way.side.slot_capacity | number }}</ng-container>&ngsp;<ng-container i18n="@@mempool.jam-chan.slots-taken">slots taken</ng-container></p>
          </section>
        </div>
        <p class="held"><b>{{ channel.pending_htlc_value_sats | number }} sats</b>&ngsp;<ng-container i18n="@@mempool.jam-chan.waiting">waiting</ng-container><ng-container *ngIf="channel.observed_at_utc"> · {{ channel.observed_at_utc | date:'MMM d, HH:mm' }}</ng-container></p>
      </article>
    </div>
  `,
  styles: [`
    .ends { align-items: stretch; display: grid; gap: 12px; margin-bottom: 16px; }
    .ends a, .ends strong { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; justify-content: center; min-height: 72px; padding: 12px 16px; text-align: center; text-decoration: none; }
    .ends a:hover { border-color: var(--u-brand); }
    .ends a span { color: var(--u-brand); }
    .ends strong { background: var(--u-brand-subtle); border-color: var(--u-brand); font-size: 1.35rem; }
    .ends small { color: var(--u-text-secondary); font-size: 1rem; font-weight: 400; }
    .ways { display: grid; gap: 16px; }
    .ways section { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 20px; }
    h2 { font-size: 1.2rem; font-weight: 700; }
    p { font-size: 1.1rem; margin: 12px 0 0; text-align: center; }
    @media (min-width: 768px) { .ends { grid-template-columns: 1fr 1.2fr 1fr; } .ways { grid-template-columns: 1fr 1fr; } }
  `],
})
export class LightningResilienceChannelDetailComponent implements OnInit, OnDestroy {
  channel: any = null;
  loadError: string | null = null;
  loading = false;
  private subscription?: Subscription;
  constructor(@Inject(ActivatedRoute) private route: ActivatedRoute, @Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.subscription?.unsubscribe();
    this.subscription = this.route.paramMap.pipe(switchMap(params => {
      const id = params.get('shortId');
      return id ? this.api.watch$<any>(() => this.api.getChannel$(id), null) : of({ value: null, error: $localize`:@@mempool.jam-chan.channel-not-found:Channel not found.`, loading: false });
    })).subscribe(state => { this.channel = state.value; this.loadError = state.error; this.loading = state.loading; this.cdr.markForCheck(); });
  }
  get ways(): { name: string; side: any }[] { return [{ name: $localize`:@@mempool.jam-chan.coming-in:Coming in`, side: this.channel?.incoming }, { name: $localize`:@@mempool.jam-chan.going-out:Going out`, side: this.channel?.outgoing }]; }
  short(key: string): string { return key ? key.slice(0, 8) + '…' + key.slice(-6) : ''; }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
