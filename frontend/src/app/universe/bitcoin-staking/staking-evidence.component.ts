import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, EotsSlashingEvidence } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent } from './staking-look';

const SAMPLE_EOTS_PK = '02e4d94d3b64c679b3ee38734fe0d15e9858df34ab941b38f15d2a937964177d61';
const SAMPLE_NONCE_POINT = '028888888888888888888888888888888888888888888888888888888888888888';
const SAMPLE_MSG_A = 'vote_block_alpha_height_858102';
const SAMPLE_MSG_B = 'vote_block_beta_height_858102';
const SAMPLE_SIG_A = '3045022100a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2022001';
const SAMPLE_SIG_B = '3045022100a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2022002';

@Component({
  selector: 'app-staking-evidence',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, FormsModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="Did a provider cheat?" i18n-heading="@@mempool.stake-cheat.did-a-provider-cheat"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && loadError"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot list penalties yet"></app-staking-off>
      <p *ngIf="!loading && !loadError && !evidenceList.length" class="mid quiet" i18n="@@mempool.stake-cheat.no-penalty-reported">No penalty reported.</p>
      <ul class="rows">
        <li *ngFor="let e of evidenceList"><a [routerLink]="['/protocols/bitcoin-staking/finality-provider' | relativeUrl, e.provider_id]"><span><b>{{ e.verified_status === 'equivocation_proven' ? say.doubleVote : say.possibleDoubleVote }}</b><small i18n="@@mempool.snapshot.block-n">Block {{ e.block_height | number }}</small><small>{{ e.submitted_at | date:'mediumDate' }}</small></span><span [class.bad]="e.verified_status === 'equivocation_proven'">{{ e.verified_status === 'equivocation_proven' ? say.reportedProven : say.notProven }}</span></a></li>
      </ul>

      <details class="panel">
        <summary i18n="@@mempool.stake-cheat.i-have-a-proof">I have a proof</summary>
        <form (ngSubmit)="verifyEvidence()">
          <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.payjoin-check.sample">Sample data</span>
            <label for="staking-evidence-public-key" i18n="@@mempool.stake-cheat.provider-key">Provider key</label>
            <input id="staking-evidence-public-key" name="public-key" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="eotsPk" (ngModelChange)="clearReport()">
            <label for="staking-evidence-nonce" i18n="@@mempool.stake-cheat.one-time-code">One-time code</label>
            <input id="staking-evidence-nonce" name="nonce" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="noncePoint" (ngModelChange)="clearReport()">
            <label for="staking-evidence-message-a" i18n="@@mempool.stake-cheat.first-vote">First vote</label>
            <input id="staking-evidence-message-a" name="message-a" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="msgA" (ngModelChange)="clearReport()">
            <label for="staking-evidence-signature-a" i18n="@@mempool.stake-cheat.first-signature">First signature</label>
            <input id="staking-evidence-signature-a" name="signature-a" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="sigA" (ngModelChange)="clearReport()">
            <label for="staking-evidence-message-b" i18n="@@mempool.stake-cheat.second-vote">Second vote</label>
            <input id="staking-evidence-message-b" name="message-b" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="msgB" (ngModelChange)="clearReport()">
            <label for="staking-evidence-signature-b" i18n="@@mempool.stake-cheat.second-signature">Second signature</label>
            <input id="staking-evidence-signature-b" name="signature-b" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" [(ngModel)]="sigB" (ngModelChange)="clearReport()">
          <button type="submit" class="btn btn-primary" [disabled]="verifying || !eotsPk.trim()">{{ verifying ? say.checking : say.check }}</button>
          <button type="button" class="btn btn-outline-primary" (click)="loadSample()" i18n="@@mempool.payjoin-check.example">Try an example</button>
        </form>
        <div aria-live="polite">
          <p *ngIf="error" class="result"><b>{{ error }}</b></p>
          <p *ngIf="report" class="result"><b>{{ report.status === 'insufficient_evidence' ? say.notEnoughToProveIt : say.thisIsNotAProof }}</b><br>{{ report.reason }}</p>
        </div>
      </details>
    </div>
  `,
  styles: [STAKING_STYLES, `
    details.panel { display: block; margin-top: 16px; padding: 8px 16px; }
    form { display: grid; gap: 10px; padding: 8px 0 16px; text-align: left; }
    label { font-weight: 700; margin: 6px 0 0; }
    input { min-height: 48px; }
    .u-sample-badge { justify-self: center; }
    .result { background: var(--u-surface-inset); border-radius: var(--u-radius-md); margin: 0 0 16px; padding: 16px; }
  `],
})
export class StakingEvidenceComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    doubleVote: $localize`:@@mempool.stake-cheat.double-vote:Double vote`,
    possibleDoubleVote: $localize`:@@mempool.stake-cheat.possible-double-vote:Possible double vote`,
    reportedProven: $localize`:@@mempool.stake-cheat.reported-proven:Reported proven`,
    notProven: $localize`:@@mempool.stake-cheat.not-proven:Not proven`,
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    notEnoughToProveIt: $localize`:@@mempool.stake-cheat.not-enough-to-prove-it:Not enough to prove it`,
    thisIsNotAProof: $localize`:@@mempool.stake-cheat.this-is-not-a-proof:This is not a proof`,
  };
  evidenceList: EotsSlashingEvidence[] = [];
  loading = true;
  /** Why the list is missing. Kept apart from a failed check of your own proof. */
  loadError: string | null = null;
  off = false;
  error: string | null = null;
  eotsPk = '';
  noncePoint = '';
  msgA = '';
  msgB = '';
  sigA = '';
  sigB = '';
  verifying = false;
  report: any = null;
  private sub?: Subscription;
  private verifySub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.clearReport();this.evidenceList=[];this.loading=true;this.off=false;this.loadError=null;},
      () => this.stakingApi.getEvidence$(), data => {this.evidenceList=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.off=sourceOff(err);this.loadError=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }
  get isSample(): boolean {
    const t = (v: string) => (v || '').trim();
    const sigs = t(this.sigA) + '|' + t(this.sigB);
    return t(this.eotsPk) === SAMPLE_EOTS_PK && t(this.noncePoint) === SAMPLE_NONCE_POINT
      && t(this.msgA) === SAMPLE_MSG_A && t(this.msgB) === SAMPLE_MSG_B
      && (sigs === '|' || sigs === SAMPLE_SIG_A + '|' + SAMPLE_SIG_B);
  }
  clearReport(): void {this.verifySub?.unsubscribe();this.verifying=false;this.report=null;this.error=null;this.cdr.markForCheck();}

  loadSample(): void {
    this.clearReport();
    this.sigA = '';
    this.sigB = '';
    this.eotsPk = SAMPLE_EOTS_PK;
    this.noncePoint = SAMPLE_NONCE_POINT;
    this.msgA = SAMPLE_MSG_A;
    this.msgB = SAMPLE_MSG_B;
    this.cdr.markForCheck();
  }

  verifyEvidence(): void {
    this.clearReport();
    this.verifying = true;
    this.report = null;

    this.verifySub = this.stakingApi
      .verifyEvidence$({
        eots_pk: this.eotsPk,
        nonce_point: this.noncePoint,
        message_a: this.msgA,
        message_b: this.msgB,
        signature_a: this.sigA,
        signature_b: this.sigB,
      })
      .subscribe({
        next: (res) => {
          if (res?.verified !== false || !['invalid_evidence','insufficient_evidence'].includes(res.status) || typeof res.reason !== 'string') {
            this.error = 'Could not confirm this proof (no supported cryptographic receipt).';
            this.report = null;
          } else {this.report = res;}
          this.verifying = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.verifying = false;
          this.report = null;
          this.error = sourceOff(err) ? $localize`:@@mempool.stake-cheat.we-cannot-check-this-proof-yet:We cannot check this proof yet` : loadFailureMessage(classifyLoadFailure(err));
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.verifySub?.unsubscribe();
    this.report = null;
  }
}
