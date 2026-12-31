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
import { plainSummary, rulesLabel } from './proposal-view';

@Component({
  selector: 'app-consensus-compare',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ProposalPictureComponent, ProposalStageComponent, UpgradeHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <app-upgrade-head on="compare" heading="Compare upgrades" i18n-heading="@@mempool.upg-compare.compare-upgrades"></app-upgrade-head>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div i18n="@@mempool.common.loading">Loading…</div>
      </div>

      <div *ngIf="error" class="my-3">
        <p class="text-muted" role="status" i18n="@@mempool.common.off">Not available right now.</p>
        <button type="button" class="btn btn-primary" (click)="load()" i18n="@@mempool.common.retry">Retry</button>
      </div>

      <table *ngIf="!loading && proposals.length > 0" class="compare">
        <thead>
          <tr>
            <th scope="col" i18n="@@mempool.upg-compare.proposal">Proposal</th>
            <th scope="col" i18n="@@mempool.upg-compare.rules">Rules</th>
            <th scope="col" *ngIf="scored" i18n="@@mempool.upg-compare.power">Power</th>
            <th scope="col" *ngIf="rated" i18n="@@mempool.upg-compare.risk">Risk</th>
            <th scope="col" i18n="@@mempool.snap-say.t-progress">Progress</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let p of proposals">
            <th scope="row">
              <div class="what">
                <app-proposal-picture [proposal]="p"></app-proposal-picture>
                <div>
                  <a [routerLink]="['/labs/consensus' | relativeUrl, p.proposal_id]">{{ p.title }}</a>
                  <span>{{ plain(p) }}</span>
                </div>
              </div>
            </th>
            <td><i aria-hidden="true" i18n="@@mempool.upg-compare.rules">Rules</i>{{ rules(p) }}</td>
            <td *ngIf="scored"><i aria-hidden="true" i18n="@@mempool.upg-compare.power">Power</i>{{ outOf(p.expressiveness_score) }}</td>
            <td *ngIf="rated"><i aria-hidden="true" i18n="@@mempool.upg-compare.risk">Risk</i>{{ p.security_surface_rating ? (p.security_surface_rating | titlecase) : txt.unknown }}</td>
            <td><app-proposal-stage [proposal]="p"></app-proposal-stage></td>
          </tr>
        </tbody>
      </table>
    </div>
  `,
  styles: [
    `
      .alert {
        overflow-wrap: anywhere;
      }
      .text-muted {
        color: var(--u-text-muted) !important;
      }
      .compare { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-collapse: separate; border-radius: 16px; border-spacing: 0; width: 100%; }
      .compare th, .compare td { padding: 16px; text-align: start; vertical-align: middle; white-space: normal; }
      .compare tbody th, .compare tbody td { border-top: 1px solid var(--u-border); }
      .compare thead th { color: var(--u-text-secondary); font-size: 14px; }
      .what { align-items: center; display: flex; gap: 20px; }
      .what app-proposal-picture { flex: 0 0 264px; }
      .compare a { align-items: center; display: inline-flex; font-weight: 700; min-height: 44px; overflow-wrap: anywhere; text-decoration: underline; }
      .compare th span { color: var(--u-text-secondary); display: block; font-weight: 400; }
      .compare app-proposal-stage { display: block; min-width: 220px; }
      .compare i { display: none; }
      /* The table needs about 1000px. A phone held sideways has less, so it gets the cards too. */
      @media (max-width: 1099px) {
        .compare, .compare tbody { background: none; border: 0; display: block; }
        .compare thead { clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; width: 1px; }
        .compare tr { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; display: block; margin-bottom: 16px; padding: 16px; }
        .compare tbody th, .compare tbody td { border: 0; display: block; padding: 0 0 12px; }
        .compare tbody td:last-child { padding: 0; }
        .compare td { display: flex !important; justify-content: space-between; }
        .compare app-proposal-stage { flex: 1; }
        .compare i { color: var(--u-text-secondary); display: inline; font-style: normal; }
      }
      @media (max-width: 767px) {
        .what { align-items: stretch; flex-direction: column; gap: 8px; }
        .what app-proposal-picture { flex: none; }
      }
    `,
  ],
})
export class ConsensusCompareComponent implements OnInit, OnDestroy {
  outOf(score: number | null): string { return score === null ? this.txt.unknown : $localize`:@@mempool.upg-compare.of:${score}:n: of 100`; }
  /** Words the page switches between. */
  readonly txt = {
    unknown: $localize`:@@mempool.common.unknown:Unknown`,
  };
  proposals: ConsensusProposal[] = [];
  loading = true;
  readonly plain = plainSummary;
  readonly rules = rulesLabel;
  /** Columns nobody has values for stay away. */
  get scored(): boolean { return this.proposals.some(p => p.expressiveness_score !== null); }
  get rated(): boolean { return this.proposals.some(p => p.security_surface_rating !== null); }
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
        error: () => {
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
