import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { LightningReliabilityApiService, LightningClosureForensics } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { sourceOff } from '@app/universe/page-state/source-off';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, sats } from './lightning-look';

@Component({
  selector: 'app-lightning-closure-forensics',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, LightningHeadComponent, LightningOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head heading="A channel closed" i18n-heading="@@mempool.ln-closed.a-channel-closed"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-lightning-off *ngIf="off" says="We cannot read this closing yet"></app-lightning-off>
      <section *ngIf="!loading && forensics" class="panel">
        <h2>{{ how }}</h2>
        <div class="split" aria-hidden="true" *ngIf="forensics.reclaimed_balance_sats + forensics.contested_balance_sats > 0"><i class="paid" [style.flex-grow]="forensics.reclaimed_balance_sats"></i><i class="held" [style.flex-grow]="forensics.contested_balance_sats"></i></div>
        <ul class="rows">
          <li><span class="key"><i class="paid" aria-hidden="true"></i><ng-container i18n="@@mempool.swap.s-paid">Paid out</ng-container></span><b>{{ amount(forensics.reclaimed_balance_sats) }}</b></li>
          <li><span class="key"><i class="held" aria-hidden="true"></i><ng-container i18n="@@mempool.ln-closed.not-settled-yet">Not settled yet</ng-container></span><b>{{ amount(forensics.contested_balance_sats) }}</b></li>
          <li *ngIf="forensics.timelock_delay_blocks > 0"><span i18n="@@mempool.ln-closed.lock-lasts">Lock lasts</span><b i18n="@@mempool.ln-closed.n-blocks-about-n">{{ forensics.timelock_delay_blocks | number }} blocks, about {{ wait }}</b></li>
        </ul>
        <a class="btn btn-primary" [routerLink]="['/tx' | relativeUrl, forensics.closure_txid]" i18n="@@mempool.ark.see-payment">See the payment</a>
      </section>
    </div>
  `,
  styles: [LIGHTNING_STYLES, `
    .split { display: flex; gap: 3px; height: 26px; width: 100%; }
    .split i { border-radius: 6px; flex-basis: 0; }
    .key { align-items: center; display: inline-flex; gap: 10px; }
    .key i { border-radius: 5px; height: 18px; width: 18px; }
    .paid { background: var(--u-state-proven); }
    .held { background: var(--u-state-pending); }
  `],
})
export class LightningClosureForensicsComponent implements OnInit, OnDestroy {
  forensics: LightningClosureForensics | null = null;
  loading = true;
  error: string | null = null;
  off = false;
  readonly amount = sats;
  get how(): string { return { cooperative: $localize`:@@mempool.ln-rel.both-sides-agreed:Both sides agreed`, unilateral: $localize`:@@mempool.ln-rel.one-side-left-alone:One side left alone`, penalty_breach: $localize`:@@mempool.ln-closed.one-side-was-caught-cheating:One side was caught cheating` }[this.forensics!.closure_type] ?? $localize`:@@mempool.ln-closed.closed:Closed`; }
  get wait(): string { const hours = this.forensics!.timelock_delay_blocks / 6; return hours < 48 ? Math.max(1, Math.round(hours)) + (Math.round(hours) > 1 ? ' hours' : ' hour') : Math.round(hours / 24) + ' days'; }
  private sub = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.route.paramMap.subscribe(params => {
        const txid = params.get('txid');
        if (txid) {
          this.fetchForensics(txid);
        }
      })
    );
  }

  private fetchForensics(txid: string): void {
    this.loading = true; this.forensics = null; this.error = null; this.off = false;
    this.sub.add(
      this.api.getClosureForensics$(txid).subscribe({
        next: data => {
          this.forensics = data;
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
