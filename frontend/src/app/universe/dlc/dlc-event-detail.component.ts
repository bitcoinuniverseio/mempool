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
import { DLC_STYLES, DlcHeadComponent, DlcOffComponent, kindOf, signedSays } from './dlc-look';

@Component({
  selector: 'app-dlc-event-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcHeadComponent, DlcOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head [heading]="event?.event_id || 'A question for the judge'"></app-dlc-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-dlc-off *ngIf="off"></app-dlc-off>
      <section *ngIf="!loading && event as ev" class="panel">
        <p *ngIf="conflict" class="alarm" role="alert"><b>Do not rely on this answer.</b> The judge gave two.</p>
        <ng-container *ngIf="answers?.length; else open"><p>The answer</p><p class="big">{{ answers![0].outcomes.join(', ') }}</p><p [class.good]="answers![0].verified === true && !conflict">{{ signedSays(answers![0].verified) }}</p></ng-container>
        <ng-template #open><h2>{{ answers === null ? 'We do not know the answer' : 'No answer yet' }}</h2></ng-template>
        <p>{{ kindOf(ev) }}<ng-container *ngIf="ev.event_descriptor?.min_value !== undefined && ev.event_descriptor?.max_value !== undefined">, from {{ ev.event_descriptor.min_value | number }} to {{ ev.event_descriptor.max_value | number }}</ng-container></p>
        <ul *ngIf="ev.event_descriptor?.outcomes?.length" class="chips"><li *ngFor="let out of ev.event_descriptor.outcomes">{{ out }}</li></ul>
        <p *ngIf="ev.event_maturity_epoch">Answer due {{ ev.event_maturity_epoch * 1000 | date:'d MMM y, HH:mm' }}</p>
        <a class="btn btn-primary" [routerLink]="'/contracts/dlc/oracles' | relativeUrl">Check the signature myself</a>
        <a class="btn btn-outline-primary" [routerLink]="['/contracts/dlc/oracle' | relativeUrl, ev.oracle_id]">See the judge</a>
        <details><summary>Details</summary><dl class="more"><dt>Judge</dt><dd>{{ ev.oracle_id }}</dd><dt>Signature on the question</dt><dd>{{ ev.announcement_signature || 'Not known' }}</dd><ng-container *ngIf="ev.nonces?.length"><dt>One-time keys</dt><dd *ngFor="let nonce of ev.nonces">{{ nonce }}</dd></ng-container><ng-container *ngFor="let a of answers"><dt>Signature on the answer</dt><dd *ngFor="let sig of a.signatures">{{ sig }}</dd></ng-container></dl></details>
      </section>
    </div>
  `,
  styles: [DLC_STYLES, `
    .chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    .chips li { background: var(--u-surface-inset); border-radius: 999px; overflow-wrap: anywhere; padding: 8px 16px; }
    .alarm { overflow-wrap: anywhere; }
  `],
})
export class DlcEventDetailComponent implements OnInit, OnDestroy {
  readonly kindOf = kindOf;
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
      if(!id){this.error='No ID in this link.';this.cdr.markForCheck();return;}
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
