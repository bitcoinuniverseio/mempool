import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription, Subject } from 'rxjs';
import { GlobalNetworkApiService, GlobalNetworkDnsSeed, GlobalNetworkDnsReport } from './global-network.service';
import { StateService } from '@app/services/state.service';
import { globalRead$ } from './global-network-observations';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { GLOBAL_STYLES, GlobalHeadComponent } from './global-look';

@Component({
  selector: 'app-global-network-seeds',
  standalone: true,
  imports: [PageStateComponent, CommonModule, GlobalHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="How a new node finds the others" i18n-heading="@@mempool.nodes.s-title"></app-global-head>
      <section class="panel">
        <svg class="picture" viewBox="0 0 320 104" role="img" aria-label="A new node asks a helper, and the helper points to other nodes." i18n-aria-label="@@mempool.nodes.s-picture">
          <rect x="8" y="26" width="64" height="44" rx="6" /><path d="M30 86h20M40 70v16" /><path class="hot" d="M86 48h34M112 40l8 8-8 8" />
          <circle class="hot tint" cx="160" cy="36" r="14" /><path class="hot tint" d="M134 84c0-34 52-34 52 0z" /><path class="hot" d="M200 48h30M222 40l8 8-8 8" />
          <circle cx="262" cy="22" r="9" /><circle cx="300" cy="48" r="9" /><circle cx="262" cy="78" r="9" /><path d="M269 28l23 14M269 72l23-18M262 31v38" />
        </svg>
        <p i18n="@@mempool.nodes.s-people">These people run the address books.</p>
      </section>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry()"></app-page-state>
      <p *ngIf="!loading && report && !seeds.length" class="mid" i18n="@@mempool.nodes.s-none">None for this network.</p>
      <ul class="cards">
        <li *ngFor="let s of seeds"><b>{{ s.maintainer && s.maintainer !== 'chainparams' ? s.maintainer : s.hostname }}</b><span class="quiet">{{ s.hostname }}</span><span [class.good]="gave(s) === 'yes'" [class.bad]="gave(s) === 'error'">{{ says(s) }}</span></li>
      </ul>
      <details *ngIf="report"><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.nodes.network">Network</dt><dd>{{ report.configured_network }}</dd><dt i18n="@@mempool.nodes.checked-at">Checked at</dt><dd>{{ seeds[0] ? (seeds[0].last_query_at | date:'medium') : words.unknown }}</dd><dt i18n="@@mempool.nodes.s-given">Addresses they gave</dt><dd i18n="@@mempool.nodes.s-untested">We did not test them.</dd><dt i18n="@@mempool.nodes.note">Note</dt><dd>{{ report.scope }}</dd></dl></details>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    .picture { color: var(--u-text-secondary); fill: none; max-width: 420px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .tint { fill: var(--u-brand-subtle); }
  `],
})
export class GlobalNetworkSeedsComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    unknown: $localize`:@@mempool.nodes.unknown:Not known`,
  };
  gave(s: GlobalNetworkDnsSeed): 'yes' | 'nothing' | 'error' | 'unknown' {
    if (s.error) { return 'error'; }
    if (s.active === null || s.discovered_addrs_count === null) { return 'unknown'; }
    return s.active && s.discovered_addrs_count > 0 ? 'yes' : 'nothing';
  }
  says(s: GlobalNetworkDnsSeed): string {
    return { yes: $localize`:@@mempool.nodes.gave:Addresses given: ${(s.discovered_addrs_count ?? 0).toLocaleString('en-US')}:INTERPOLATION:`, nothing: $localize`:@@mempool.nodes.gave-none:Gave none this time`, error: $localize`:@@mempool.nodes.not-asked:Could not ask`, unknown: $localize`:@@mempool.nodes.unknown:Not known` }[this.gave(s)];
  }
  seeds: GlobalNetworkDnsSeed[] = [];
  report: GlobalNetworkDnsReport | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();
  private retrySignal = new Subject<void>();
  constructor(
    private api: GlobalNetworkApiService,
    private cd: ChangeDetectorRef,
    private state: StateService | null = inject(StateService, { optional: true })
  ) {}
  ngOnInit(): void {
    this.sub.add(globalRead$(this.state, this.retrySignal, () => this.api.getDnsSeeds$()).subscribe(result => {
      this.report = result.value; this.seeds = result.value?.seeds ?? [];
      this.loading = result.kind === 'loading'; this.error = result.error; this.cd.markForCheck();
    }));
  }
  retry(): void { this.retrySignal.next(); }
  ngOnDestroy(): void { this.sub.unsubscribe(); this.retrySignal.complete(); }
}
