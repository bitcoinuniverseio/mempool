import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LightningReliabilityApiService, LightningChannelLifecycle } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { sourceOff } from '@app/universe/page-state/source-off';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, btc } from './lightning-look';

@Component({
  selector: 'app-lightning-channel-lifecycle',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, LightningHeadComponent, LightningOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head heading="Lightning channel" i18n-heading="@@mempool.ln-chan.lightning-channel"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-lightning-off *ngIf="off" says="We cannot read this channel yet"></app-lightning-off>
      <ng-container *ngIf="!loading && channel">
        <section class="panel">
          <div class="pair">
            <span class="end"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" /></svg><b>{{ channel.node1_alias || txt.unnamed }}</b></span>
            <span class="wire" [class.off]="channel.status !== 'active'"><b>{{ amount(channel.capacity_sats) }}</b></span>
            <span class="end"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" /></svg><b>{{ channel.node2_alias || txt.unnamed }}</b></span>
          </div>
          <h2 [class.good]="channel.status === 'active'">{{ channel.status === 'active' ? 'Open' : ended }}</h2>
          <dl class="facts"><div><dt i18n="@@mempool.ln-chan.opened-in-block">Opened in block</dt><dd>{{ channel.opened_height | number }}</dd></div><div *ngIf="channel.closed_height"><dt i18n="@@mempool.ln-chan.closed-in-block">Closed in block</dt><dd>{{ channel.closed_height | number }}</dd></div></dl>
          <a class="btn btn-primary" *ngIf="channel.closure_txid" [routerLink]="['/lightning/closure' | relativeUrl, channel.closure_txid]" i18n="@@mempool.ln-chan.who-got-what">Who got what?</a>
          <a class="btn btn-outline-primary" [routerLink]="['/tx' | relativeUrl, channel.funding_txid]" i18n="@@mempool.ln-chan.see-the-opening-payment">See the opening payment</a>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.ln-chan.channel">Channel</dt><dd>{{ channel.short_channel_id }}</dd><dt i18n="@@mempool.ln-chan.first-node">First node</dt><dd><code>{{ channel.node1_pubkey }}</code></dd><dt i18n="@@mempool.ln-chan.second-node">Second node</dt><dd><code>{{ channel.node2_pubkey }}</code></dd></dl></details>
        </section>
      </ng-container>
    </div>
  `,
  styles: [LIGHTNING_STYLES, `
    .pair { align-items: start; display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(90px, 1.2fr) minmax(0, 1fr); width: 100%; }
    .end { display: grid; gap: 8px; justify-items: center; overflow-wrap: anywhere; }
    .end svg { background: var(--u-brand-subtle); border-radius: 50%; color: var(--u-brand); fill: currentColor; height: 60px; padding: 15px; width: 60px; }
    .wire { border-bottom: 5px solid var(--u-brand); height: 33px; margin-inline: -4px; }
    .wire.off { border-bottom: 5px dashed var(--u-border-strong); }
    .keys { margin: 8px 0 0; text-align: left; }
    .keys dt { color: var(--u-text-secondary); font-weight: 400; }
    .keys dd { margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
})
export class LightningChannelLifecycleComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    unnamed: $localize`:@@mempool.ln-life.unnamed:Unnamed`,
  };
  channel: LightningChannelLifecycle | null = null;
  loading = true;
  error: string | null = null;
  off = false;
  readonly amount = btc;
  get ended(): string {
    const how: Record<string, string> = { cooperative: 'Closed, both sides agreed', unilateral: 'Closed by one side alone', penalty_breach: 'Closed, one side was caught cheating' };
    return how[this.channel?.closure_type ?? ''] ?? 'Closed';
  }
  private sub = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.route.paramMap.subscribe(params => {
        const shortId = params.get('shortId');
        if (shortId) {
          this.fetchChannel(shortId);
        }
      })
    );
  }

  private fetchChannel(shortId: string): void {
    this.loading = true; this.channel = null; this.error = null; this.off = false;
    this.sub.add(
      this.api.getChannelLifecycle$(shortId).subscribe({
        next: data => {
          this.channel = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.off = sourceOff(err);
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
