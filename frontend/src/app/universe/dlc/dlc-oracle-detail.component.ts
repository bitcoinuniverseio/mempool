import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcOracle } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { DlcOffComponent } from './dlc-look';

@Component({
  selector: 'app-dlc-oracle-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <a class="back" [routerLink]="'/contracts/dlc/oracles' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg><ng-container i18n="@@mempool.dlc-judge.all-judges">All judges</ng-container></a>
      <app-page-state [loading]="loading" [error]="!off && error" (retry)="load()"></app-page-state>
      <app-dlc-off *ngIf="off"></app-dlc-off>
      <article *ngIf="!loading && oracle">
        <svg class="picture" viewBox="0 0 300 120" aria-hidden="true">
          <rect x="14" y="28" width="76" height="64" rx="9" /><path d="M28 74l14-16 12 9 20-24" /><path class="wire" d="M98 60h32M170 60h32M122 52l8 8-8 8M194 52l8 8-8 8" />
          <circle class="eye" cx="150" cy="60" r="30" /><path class="eye" d="M130 60q20-22 40 0q-20 22-40 0" /><circle class="dot" cx="150" cy="60" r="6" />
          <rect x="210" y="28" width="76" height="64" rx="9" /><path class="good" d="m232 60 12 12 22-24" />
        </svg>
        <h1>{{ oracle.display_name }}</h1>
        <p class="state" [class.good]="oracle.health === 'healthy'" [class.bad]="oracle.health === 'inactive'"><span aria-hidden="true"></span>{{ health[oracle.health] ?? say.notKnown }}</p>
        <p class="two" role="alert" *ngIf="oracle.coverage?.active_conflicts > 0"><b i18n="@@mempool.dlc-judge.do-not-rely-on-this-judge">Do not rely on this judge.</b>&ngsp;<ng-container i18n="@@mempool.dlc-judge.it-signed-two-answers-to-the-same">It signed two answers to the same question.</ng-container></p>
        <dl>
          <div *ngIf="oracle.coverage?.announced_events >= 0"><dt i18n="@@mempool.dlc-judge.questions">Questions</dt><dd>{{ oracle.coverage.announced_events | number }}</dd></div>
          <div *ngIf="oracle.coverage?.total_attestations >= 0"><dt i18n="@@mempool.dlc-judge.answers">Answers</dt><dd>{{ oracle.coverage.total_attestations | number }}</dd></div>
          <div *ngIf="oracle.last_success_at"><dt i18n="@@mempool.dlc-judge.last-seen">Last seen</dt><dd>{{ oracle.last_success_at | date:'MMM d, y' }}</dd></div>
        </dl>
        <a class="btn btn-primary" [routerLink]="'/contracts/dlc/oracles' | relativeUrl" i18n="@@mempool.dlc-judge.check-an-answer">Check an answer</a>
        <details><summary i18n="@@mempool.dlc-judge.key-and-address">Key and address</summary><p>{{ oracle.oracle_public_key }}</p><p>{{ oracle.endpoint }}</p></details>
      </article>
    </div>
  `,
  styles: [`
    .back { align-items: center; display: inline-flex; font-weight: 600; gap: 6px; min-height: 44px; }
    .back svg { height: 20px; width: 20px; }
    article { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 14px; margin-top: 8px; padding: 32px 16px; text-align: center; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    .picture { color: var(--u-text-muted); max-width: clamp(400px, 38.0952vw, 560px); width: 100%; }
    .wire, .eye { stroke: var(--u-brand); }
    circle.eye { fill: var(--u-brand-subtle); }
    .dot { fill: var(--u-brand); stroke: none; }
    svg .good { stroke: var(--u-state-proven); stroke-width: 5; }
    h1 { font-size: clamp(1.5rem, 1rem + 2.1vw, 3rem); margin: 0; overflow-wrap: anywhere; }
    p { margin: 0; }
    .state { align-items: center; display: inline-flex; font-size: 1.1rem; gap: 10px; }
    .state span { background: var(--u-state-pending); border-radius: 50%; height: 14px; width: 14px; }
    .state.good span { background: var(--u-state-proven); }
    .state.bad span { background: var(--u-state-unavailable); }
    .two { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); font-size: 1.1rem; padding: 14px 18px; }
    dl { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 0; max-width: clamp(640px, 56.0762vw, 864px); width: 100%; }
    @media (max-width: 575px) { dl { grid-template-columns: 1fr 1fr; } dl div:last-child:nth-child(odd) { grid-column: 1 / -1; } }
    dl div { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 14px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 48px; }
    details { max-width: 100%; }
    details p { overflow-wrap: anywhere; padding: 4px 0; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; justify-content: center; list-style: none; min-height: 44px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); width: 10px; }
    details[open] summary::after { transform: translateY(2px) rotate(-135deg); }
  `],
})
export class DlcOracleDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    notKnown: $localize`:@@mempool.dlc-event.not-known:Not known`,
  };
  readonly health: Record<string, string> = { healthy: $localize`:@@mempool.dlc-judge.answering:Answering`, degraded: $localize`:@@mempool.dlc-judge.answers-slowly:Answers slowly`, inactive: $localize`:@@mempool.dlc-judge.not-answering:Not answering` };
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  oracle: DlcOracle | null = null;
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private dlcApi: DlcApiService,
    private cdr: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void { this.load(); }
  load(): void {
    this.sub?.unsubscribe();
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.oracle=null;this.error=null;this.off=false;this.loading=false;
      const id=params.get('oracleId');
      if(!id){this.error=$localize`:@@mempool.dlc-event.no-id-in-this-link:No ID in this link.`;this.cdr.markForCheck();return;}
      this.loading=true;this.cdr.markForCheck();
      this.request=this.dlcApi.getOracleById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.oracle_id!==id){this.error=$localize`:@@mempool.common.off:Not available right now.`;}
        else this.oracle=data;
        this.cdr.markForCheck();
      },error:err=>{this.off=sourceOff(err);this.loading=false;this.error=$localize`:@@mempool.common.off:Not available right now.`;this.cdr.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.oracle=null;this.loading=false;}
}
