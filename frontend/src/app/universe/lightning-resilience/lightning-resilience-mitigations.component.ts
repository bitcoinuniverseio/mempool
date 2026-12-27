import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { LightningHeadComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

/** Each idea in one line and one picture. The rest comes from its own document. */
const WAYS: Record<string, { name: string; text: string; icon: string }> = {
  htlc_slot_caps: { name: $localize`:@@mempool.jam-guard.slot-limit:Slot limit`, text: $localize`:@@mempool.jam-guard.only-so-many-payments-may-wait-at-on:Only so many payments may wait at once.`, icon: 'M8 10h8M8 16h8M8 22h8M22 6v20M26 16h-8' },
  hold_time_fees: { name: $localize`:@@mempool.jam-guard.fee-for-waiting:Fee for waiting`, text: $localize`:@@mempool.jam-guard.holding-a-slot-longer-costs-more:Holding a slot longer costs more.`, icon: 'M16 5a11 11 0 1 1 0 22a11 11 0 0 1 0-22M16 10v6l4 3' },
  circuit_breaker: { name: $localize`:@@mempool.jam-node.circuit-breaker:Circuit breaker`, text: $localize`:@@mempool.jam-guard.one-neighbour-cannot-fill-every-slot:One neighbour cannot fill every slot.`, icon: 'M4 16h7l8-7M21 16h7M11 14v4M21 14v4' },
  onion_rate_limiting: { name: $localize`:@@mempool.jam-guard.message-limit:Message limit`, text: $localize`:@@mempool.jam-guard.too-many-messages-are-turned-away:Too many messages are turned away.`, icon: 'M5 8h22v14H15l-6 5v-5H5zM11 15h10' },
};

@Component({
  selector: 'app-lightning-resilience-mitigations',
  standalone: true,
  imports: [CommonModule, PageStateComponent, LightningHeadComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Keep channels open" i18n-title="@@mempool.jam-guard.keep-channels-open"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="loadError" (retry)="load()"></app-page-state>
      <ul>
        <li *ngFor="let m of mitigations">
          <a [href]="m.specification_url" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path [attr.d]="way(m).icon" /></svg>
            <strong>{{ way(m).name }}</strong>
            <span>{{ way(m).text }}</span>
            <em i18n="@@mempool.jam-guard.read-more">Read more</em>
          </a>
        </li>
      </ul>
    </div>
  `,
  styles: [`
    ul { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); list-style: none; margin: 0; padding: 0; }
    a { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 20px; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    svg { background: var(--u-brand-subtle); border-radius: 16px; height: 72px; padding: 14px; width: 72px; }
    path { fill: none; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; }
    strong { font-size: 1.2rem; }
    span { color: var(--u-text-secondary); }
    em { color: var(--u-brand); font-style: normal; font-weight: 600; margin-top: auto; }
  `],
})
export class LightningResilienceMitigationsComponent implements OnInit, OnDestroy {
  mitigations: any[] = [];
  loadError: string | null = null;
  loading = false;
  private subscription?: Subscription;
  constructor(@Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.subscription?.unsubscribe();
    this.subscription = this.api.watch$<any[]>(() => this.api.getMitigations$(), []).subscribe(state => {
      this.mitigations = state.value; this.loadError = state.error; this.loading = state.loading; this.cdr.markForCheck();
    });
  }
  way(m: any): { name: string; text: string; icon: string } { return WAYS[m.capability_id] ?? { name: m.name, text: '', icon: WAYS.htlc_slot_caps.icon }; }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
