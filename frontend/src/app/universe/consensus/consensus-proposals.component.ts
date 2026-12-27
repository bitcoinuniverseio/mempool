import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConsensusApiService, ConsensusProposal } from './consensus.service';
import { UpgradeHeadComponent } from './upgrade-head.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ProposalPictureComponent } from './proposal-picture.component';
import { ProposalStageComponent } from './proposal-stage.component';
import { plainSummary } from './proposal-view';

@Component({
  selector: 'app-consensus-proposals',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ProposalPictureComponent, ProposalStageComponent, UpgradeHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <app-upgrade-head on="proposals" heading="Bitcoin upgrades" i18n-heading="@@mempool.upgrades.bitcoin-upgrades"></app-upgrade-head>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div i18n="@@mempool.common.loading">Loading…</div>
      </div>

      <div *ngIf="error" class="my-3">
        <p class="text-muted" role="status" i18n="@@mempool.common.off">Not available right now.</p>
        <button type="button" class="btn btn-primary" (click)="load()" i18n="@@mempool.common.retry">Retry</button>
      </div>

      <ul *ngIf="!loading && proposals.length > 0" class="proposals">
        <li *ngFor="let p of proposals">
          <app-proposal-picture [proposal]="p"></app-proposal-picture>
          <h2>{{ p.title }}</h2>
          <p>{{ plain(p) }}</p>
          <app-proposal-stage [proposal]="p"></app-proposal-stage>
          <div class="links">
            <a [routerLink]="['/labs/consensus' | relativeUrl, p.proposal_id]" class="btn btn-outline-primary" [attr.aria-label]="'Open ' + p.title" i18n="@@mempool.upgrades.open">Open</a>
            <a *ngIf="p.bip_number" [href]="p.spec_url" target="_blank" rel="noopener">BIP {{ p.bip_number }} ↗</a>
          </div>
        </li>
      </ul>
    </div>
  `,
  styles: [
    `
      .proposals { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); list-style: none; margin: 0; padding: 0; }
      .proposals li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; display: flex; flex-direction: column; padding: 16px; }
      .proposals h2 { font-size: 18px; font-weight: 700; margin: 16px 0 6px; overflow-wrap: anywhere; }
      .proposals p { color: var(--u-text-secondary); margin: 0 0 16px; }
      .proposals app-proposal-stage { margin-top: auto; }
      .links { align-items: center; display: flex; justify-content: space-between; margin-top: 16px; }
      .links .btn { text-decoration: none; }
      .links a { align-items: center; display: inline-flex; min-height: 44px; }
    `,
  ],
})
export class ConsensusProposalsComponent implements OnInit, OnDestroy {
  proposals: ConsensusProposal[] = [];
  loading = true;
  readonly plain = plainSummary;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: ConsensusApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.loading = true;
    this.sub.add(
      this.api.getProposals$().subscribe({
        next: (data) => {
          this.proposals = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: (err) => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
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
