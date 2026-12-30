import { Component,ChangeDetectionStrategy,ChangeDetectorRef,OnDestroy,OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription,distinctUntilChanged,startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { looksLikeSecret } from '../workbench/psbt-inspect';
import { DlcApiService } from './dlc.service';
import { ORACLE_SAMPLE } from './oracle-verification-sample';
const SAMPLE_ANNOUNCEMENT=JSON.stringify(ORACLE_SAMPLE.announcement,null,2);
const SAMPLE_ATTESTATION=(()=>{const {announcement,...attestation}=ORACLE_SAMPLE.attestation;return JSON.stringify(attestation,null,2);})();
import { DLC_STYLES } from './dlc-look';

const read=(text:string,otherwise:string):any=>{try{return JSON.parse(text);}catch{throw new Error(otherwise);}};

@Component({
  selector: 'app-dlc-oracle-verify',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <h2 i18n="@@mempool.dlc-sign.did-the-judge-really-sign-this">Did the judge really sign this?</h2>
      <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
      <div class="field"><label for="dlc-announcement-json" i18n="@@mempool.dlc-sign.the-question">The question</label><textarea id="dlc-announcement-json" class="form-control" rows="4" placeholder="Paste the announcement" i18n-placeholder="@@mempool.dlc-sign.paste-the-announcement" [(ngModel)]="announcementInput" (ngModelChange)="edited()" autocomplete="off" spellcheck="false"></textarea></div>
      <div class="field"><label for="dlc-attestation-json" i18n="@@mempool.dlc-sign.the-answer-if-there-is-one">The answer, if there is one</label><textarea id="dlc-attestation-json" class="form-control" rows="4" placeholder="Paste the signed result" i18n-placeholder="@@mempool.dlc-sign.paste-the-signed-result" [(ngModel)]="attestationInput" (ngModelChange)="edited()" autocomplete="off" spellcheck="false"></textarea></div>
      <div class="go"><button type="button" class="btn btn-primary" (click)="verify(attestationInput.trim() ? 'attestation' : 'announcement')" [disabled]="busy || !announcementInput.trim()">{{ busy ? say.checking : say.check }}</button><button type="button" class="btn btn-outline-primary" (click)="loadSample()" i18n="@@mempool.dlc-check.example">Example</button></div>
      <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      <div *ngIf="result" class="answer" role="status">
        <p class="says" [class.good]="result.verified === true" [class.bad]="result.verified !== true">{{ result.verified === true ? say.yesTheSignatureFits : say.noTheSignatureDoesNotFit }}</p>
        <p *ngIf="result.has_conflict === true" class="alarm"><b i18n="@@mempool.dlc-sign.the-judge-gave-two-answers">The judge gave two answers.</b></p>
        <p *ngIf="result.verified === true && result.has_conflict !== true" class="quiet" i18n="@@mempool.dlc-sign.we-did-not-look-for-a-second-answe">We did not look for a second answer.</p>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><ng-container *ngFor="let error of result.errors"><dt i18n="@@mempool.dlc-sign.problem">Problem</dt><dd>{{ error }}</dd></ng-container><ng-container *ngIf="result.verified === true"><dt>ID</dt><dd>{{ result.announcement_id || result.attestation_id }}</dd></ng-container></dl></details>
      </div>
    </section>
  `,
  styles: [DLC_STYLES, `
    .answer { display: grid; gap: 12px; width: 100%; }
    .says { font-size: 1.35rem; }
  `],
})
export class DlcOracleVerifyComponent implements OnInit,OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    yesTheSignatureFits: $localize`:@@mempool.dlc-sign.yes-the-signature-fits:✓ Yes, the signature fits`,
    noTheSignatureDoesNotFit: $localize`:@@mempool.dlc-sign.no-the-signature-does-not-fit:× No, the signature does not fit`,
  };
 announcementInput='';attestationInput='';busy=false;result:any=null;error:string|null=null;
 private networkSubscription?:Subscription;
 private generation=0;private request:Subscription|null=null;
 constructor(private api:DlcApiService,private cdr:ChangeDetectorRef,private network:StateService){}
 ngOnInit():void{this.networkSubscription=this.network.networkChanged$.pipe(startWith(this.network.network),distinctUntilChanged()).subscribe(()=>this.edited());}
 edited():void{this.generation++;this.request?.unsubscribe();this.request=null;this.busy=false;this.result=null;this.error=null;this.cdr.markForCheck();}
 get isSample():boolean{return (this.announcementInput||'').trim()===SAMPLE_ANNOUNCEMENT&&(this.attestationInput||'').trim()===SAMPLE_ATTESTATION;}
 loadSample():void{this.edited();this.announcementInput=SAMPLE_ANNOUNCEMENT;this.attestationInput=SAMPLE_ATTESTATION;}
 verify(kind:'announcement'|'attestation'):void{
  this.edited();const generation=this.generation;this.busy=true;
  try{
   if(this.announcementInput.length>300000||this.attestationInput.length>150000)throw new Error($localize`:@@mempool.dlc-sign.this-is-too-long:This is too long.`);
   const secret=looksLikeSecret(this.announcementInput)||looksLikeSecret(this.attestationInput);if(secret){this.announcementInput='';this.attestationInput='';throw new Error(secret);}
   const announcement=read(this.announcementInput,$localize`:@@mempool.dlc-sign.the-question-is-not-in-the-right-for:The question is not in the right format. Copy all of it.`);
   let request;
   if(kind==='announcement')request=this.api.verifyAnnouncement$(announcement);
   else {const attestation=read(this.attestationInput,$localize`:@@mempool.dlc-sign.the-answer-is-not-in-the-right-forma:The answer is not in the right format. Copy all of it.`);if(!attestation||typeof attestation!=='object'||Array.isArray(attestation)||attestation.announcement!==undefined)throw new Error($localize`:@@mempool.dlc-sign.put-only-the-answer-here-the-questio:Put only the answer here. The question goes above.`);request=this.api.verifyAttestation$({...attestation,announcement});}
   this.request=request.subscribe({next:result=>{if(generation===this.generation){if(!result||typeof result.verified!=='boolean'||!Array.isArray(result.errors)||!result.errors.every((error:unknown)=>typeof error==='string')||result.verified===true&&result.errors.length){this.error='Not available right now. Result incomplete.';}else{this.result=result;}this.busy=false;this.cdr.markForCheck();}},error:err=>{if(generation===this.generation){this.error=$localize`:@@mempool.common.off:Not available right now.`;this.busy=false;this.cdr.markForCheck();}}});
  }catch(error){this.error=error instanceof Error?error.message:'Malformed JSON.';this.busy=false;}
 }
 ngOnDestroy():void{this.edited();this.networkSubscription?.unsubscribe();}
}
