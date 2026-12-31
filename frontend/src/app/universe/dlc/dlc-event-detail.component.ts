import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest, of, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcAttestation, DlcEvent } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { DLC_STYLES, DlcHeadComponent, DlcOffComponent, questionOf, signedSays } from './dlc-look';

@Component({
  selector: 'app-dlc-event-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcHeadComponent, DlcOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head [heading]="questionOf(event)"></app-dlc-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-dlc-off *ngIf="off"></app-dlc-off>
      <section *ngIf="!loading && event as ev" class="panel">
        <p *ngIf="conflict" class="alarm" role="alert"><b i18n="@@mempool.dlc-event.do-not-rely-on-this-answer">Do not rely on this answer.</b>&ngsp;<ng-container i18n="@@mempool.dlc-event.the-judge-gave-two">The judge gave two.</ng-container></p>
        <ng-container *ngIf="answers?.length; else open"><p i18n="@@mempool.dlc-event.the-answer">The answer</p><p class="big">{{ answers![0].outcomes.join(', ') }}</p><p [class.good]="answers![0].verified === true && !conflict">{{ signedSays(answers![0].verified) }}</p></ng-container>
        <ng-template #open><h2>{{ answers === null ? say.weDoNotKnowTheAnswer : say.noAnswerYet }}</h2></ng-template>
        <p *ngIf="ev.event_descriptor?.min_value !== undefined && ev.event_descriptor?.max_value !== undefined" i18n="@@mempool.dlc-event.from-n-to-n">From {{ ev.event_descriptor.min_value | number }} to {{ ev.event_descriptor.max_value | number }}</p>
        <ul *ngIf="ev.event_descriptor?.outcomes?.length > 3" class="chips"><li *ngFor="let out of ev.event_descriptor.outcomes">{{ out }}</li></ul>
        <p *ngIf="ev.event_maturity_epoch" i18n="@@mempool.dlc-event.answer-due-n">Answer due {{ ev.event_maturity_epoch * 1000 | date:'d MMM y, HH:mm' }}</p>
        <a class="btn btn-primary" [routerLink]="'/contracts/dlc/oracles' | relativeUrl" i18n="@@mempool.dlc-event.check-the-signature-myself">Check the signature myself</a>
        <a class="btn btn-outline-primary" [routerLink]="['/contracts/dlc/oracle' | relativeUrl, ev.oracle_id]" i18n="@@mempool.dlc-event.see-the-judge">See the judge</a>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.dlc-event.name-of-the-question">Name of the question</dt><dd>{{ ev.event_id }}</dd><dt i18n="@@mempool.dlc-event.judge">Judge</dt><dd>{{ ev.oracle_id }}</dd><dt i18n="@@mempool.dlc-event.signature-on-the-question">Signature on the question</dt><dd>{{ ev.announcement_signature || say.notKnown }}</dd><ng-container *ngIf="ev.nonces?.length"><dt i18n="@@mempool.dlc-event.one-time-keys">One-time keys</dt><dd *ngFor="let nonce of ev.nonces">{{ nonce }}</dd></ng-container><ng-container *ngFor="let a of answers"><dt i18n="@@mempool.dlc-event.signature-on-the-answer">Signature on the answer</dt><dd *ngFor="let sig of a.signatures">{{ sig }}</dd></ng-container></dl></details>
      </section>
    </div>
  `,
  styles: [DLC_STYLES, `
    .chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    .chips li { background: var(--u-surface-inset); border-radius: var(--u-radius-sm); overflow-wrap: anywhere; padding: 8px 16px; }
    .alarm { overflow-wrap: anywhere; }
  `],
})
export class DlcEventDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    weDoNotKnowTheAnswer: $localize`:@@mempool.dlc-event.we-do-not-know-the-answer:We do not know the answer`,
    noAnswerYet: $localize`:@@mempool.dlc-event.no-answer-yet:No answer yet`,
    notKnown: $localize`:@@mempool.dlc-event.not-known:Not known`,
  };
  readonly questionOf = questionOf;
  readonly signedSays = signedSays;
  /** The server keeps answers apart from questions. Null: we could not read them, which is not "no answer". */
  answers: DlcAttestation[] | null = null;
  get conflict(): boolean { return !!this.answers?.some(a => a.has_conflict === true); }
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  event: DlcEvent | null = null;
  private sub?: Subscription;private request?:Subscription;

  constructor(
    private route: ActivatedRoute,
    private dlcApi: DlcApiService,
    private cdr: ChangeDetectorRef,
    @Optional() private state: StateService = null
  ) {}

  ngOnInit(): void {
    this.sub=combineLatest([this.route.paramMap,(this.state ? this.state.networkChanged$.pipe(startWith(null)) : of(null))]).subscribe(([params])=>{
      this.request?.unsubscribe();this.event=null;this.answers=null;this.error=null;this.off=false;this.loading=false;
      const id=params.get('eventId');
      if(!id){this.error=$localize`:@@mempool.dlc-event.no-id-in-this-link:No ID in this link.`;this.cdr.markForCheck();return;}
      this.loading=true;this.cdr.markForCheck();
      this.request=this.dlcApi.getEventById$(id).subscribe({next:data=>{
        this.loading=false;
        if(!data||data.event_id!==id){this.error=$localize`:@@mempool.common.off:Not available right now.`;}
        else {
          this.event=data;
          this.request=this.dlcApi.getEventAnswers$(id).subscribe({next:list=>{
            this.answers=Array.isArray(list)&&list.every(x=>x?.event_id===id&&Array.isArray(x.outcomes))?list:null;this.cdr.markForCheck();
          },error:()=>{this.answers=null;this.cdr.markForCheck();}});
        }
        this.cdr.markForCheck();
      },error: err => { this.off = sourceOff(err);this.loading=false;this.error=$localize`:@@mempool.common.off:Not available right now.`;this.cdr.markForCheck();}});
    });
  }
  ngOnDestroy(): void {this.sub?.unsubscribe();this.request?.unsubscribe();this.event=null;this.loading=false;}
}
