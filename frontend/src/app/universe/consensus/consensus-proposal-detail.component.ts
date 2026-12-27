import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConsensusApiService, ConsensusProposal } from './consensus.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ProposalPictureComponent } from './proposal-picture.component';
import { ProposalStageComponent } from './proposal-stage.component';
import { plainSummary, rulesLabel } from './proposal-view';

@Component({
  selector: 'app-consensus-proposal-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ProposalPictureComponent, ProposalStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="d-flex align-items-center gap-2 mb-2">
          <a [routerLink]="'/labs/consensus' | relativeUrl" class="btn btn-sm btn-outline-secondary" i18n="@@mempool.upgrade.larr-proposals">
            &larr; Proposals
          </a>
        </div>
        <h1 class="m-0"><ng-container *ngFor="let part of titleParts">{{ part }}<wbr></ng-container></h1>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div i18n="@@mempool.common.loading">Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        <p>{{ error }}</p>
        <button *ngIf="failed" type="button" class="btn btn-primary" (click)="retry()" i18n="@@mempool.common.retry">Retry</button>
      </div>

      <div *ngIf="!loading && proposal" class="content-body">
        <section class="lead">
          <app-proposal-picture [proposal]="proposal"></app-proposal-picture>
          <p>{{ plain(proposal) }}</p>
          <app-proposal-stage [proposal]="proposal"></app-proposal-stage>
        </section>

        <dl class="facts">
          <div><dt i18n="@@mempool.upg-compare.rules">Rules</dt><dd>{{ rules(proposal) }}</dd></div>
          <div><dt i18n="@@mempool.upgrade.by">By</dt><dd>{{ proposal.author }}</dd></div>
          <div><dt i18n="@@mempool.upgrade.since">Since</dt><dd>{{ proposal.created_at | date:'mediumDate' }}</dd></div>
          <div><dt i18n="@@mempool.upgrade.spec">Spec</dt><dd><a [href]="proposal.spec_url" target="_blank" rel="noopener">{{ proposal.bip_number ? 'BIP ' + proposal.bip_number : 'Read' }} ↗</a></dd></div>
        </dl>

        <details>
          <summary i18n="@@mempool.upgrade.for-developers">For developers</summary>
          <p>{{ proposal.summary }}</p>
          <p><code *ngFor="let op of proposal.opcodes" class="me-2">{{ op }}</code></p>
        </details>

        <div *ngIf="proposal.covenant_type === 'non_recursive'" class="card p-3 bg-body-tertiary border d-flex flex-row justify-content-between align-items-center">
          <div>
            <div class="fw-semibold" i18n="@@mempool.upgrade.try-it-in-a-vault">Try it in a vault</div>
          </div>
          <a [routerLink]="'/labs/vaults/designer' | relativeUrl" [queryParams]="{proposal: proposal.proposal_id}" class="btn btn-primary" i18n="@@mempool.snap-say.t-start">
            Start
          </a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .lead, .facts { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; margin: 0 0 16px; padding: 16px; }
    .lead p { font-size: 20px; margin: 16px 0; }
    .facts > div { align-items: center; display: flex; gap: 16px; justify-content: space-between; min-height: 44px; }
    .facts dt { color: var(--u-text-secondary); font-weight: 400; }
    .facts dd { font-weight: 600; margin: 0; text-align: end; }
    .facts a { align-items: center; display: inline-flex; min-height: 44px; }
    details { margin-bottom: 16px; }
    summary { cursor: pointer; font-weight: 600; min-height: 44px; padding-top: 10px; }
  `],
})
export class ConsensusProposalDetailComponent implements OnInit, OnDestroy {
  proposal: ConsensusProposal | null = null;

  /** Long names such as CheckTemplateVerify may only break between their words. */
  get titleParts(): string[] {
    return (this.proposal?.title ?? 'Proposal').replace(/([a-z])([A-Z])/g, '$1\n$2').split('\n');
  }

  loading = true;
  failed = false;
  readonly plain = plainSummary;
  readonly rules = rulesLabel;
  private id = '';
  error: string | null = null;
  private sub = new Subscription();
  private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: ConsensusApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.route.paramMap.subscribe(params => {
        const id = params.get('proposalId');
        this.request?.unsubscribe();this.proposal=null;this.error=null;this.loading=false;
        if (id) this.fetchProposal(id); else this.error='Proposal not found.';this.cd.markForCheck();
      })
    );
  }

  retry(): void { this.request?.unsubscribe(); this.error = null; this.fetchProposal(this.id); }

  private fetchProposal(id: string): void {
    this.id = id;
    this.failed = false;
    this.loading = true;
    this.request=this.api.getProposalById$(id).subscribe({
        next: data => {
          if(data?.proposal_id!==id){this.error='Proposal not found.';this.loading=false;this.cd.markForCheck();return;}
          this.proposal = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = err?.status === 404 ? 'Proposal not found.' : $localize`:@@mempool.common.off:Not available right now.`;
          this.failed = err?.status !== 404;
          this.loading = false;
          this.cd.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();this.sub.unsubscribe();
  }
}
