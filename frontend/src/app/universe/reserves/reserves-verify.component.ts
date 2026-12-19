import { Component, OnInit, OnDestroy, Inject, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { ReservesApiService, VerificationResult } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
@Component({selector:'app-reserves-verify',standalone:true,imports:[CommonModule,FormsModule,RouterModule,RelativeUrlPipe],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="container-xl py-4"><h1>Check a proof</h1>
 <nav class="nav nav-pills flex-wrap gap-2 mb-4" aria-label="Reserves sections">
  <a class="nav-link" [routerLink]="'/intelligence/reserves' | relativeUrl">Overview</a>
  <a class="nav-link" [routerLink]="'/intelligence/reserves/providers' | relativeUrl">Providers</a>
  <a class="nav-link active" aria-current="page" [routerLink]="'/intelligence/reserves/verify' | relativeUrl">Check</a>
 </nav>
 <label for="proof-type">Proof type</label><select id="proof-type" class="form-select mb-3" [ngModel]="proofType" (ngModelChange)="setProofType($event)"><option value="bip127">Signed transaction</option><option value="merkle">Customer balance</option></select>
 <p *ngIf="proofType === 'bip127'">Paste the message and signed transaction. Nothing is sent.</p>
 <p *ngIf="proofType === 'merkle'">Paste your balance proof to check it is in the list.</p>
 <label for="proof-json">Proof</label> <span *ngIf="isSample" class="u-sample-badge">Sample data</span><textarea id="proof-json" rows="14" class="form-control font-monospace mb-3" [ngModel]="proofJson" (ngModelChange)="editProof($event)"></textarea>
 <button class="btn btn-primary me-2" [disabled]="verifying" (click)="verify()">{{ verifying ? 'Checking…' : 'Check' }}</button><button class="btn btn-outline-secondary" (click)="loadSample()">Try an example</button>
 <p *ngIf="error" role="alert" class="text-danger mt-3">{{ error }}</p>
 <article *ngIf="result" class="card p-3 mt-4"><h2 class="h5">{{ result.verified ? 'Verified' : result.inclusion_verified ? 'In the list, provider not confirmed' : 'Not verified' }} <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
 <p>{{ result.scope }}</p><dl><dt>Verified amount</dt><dd>{{ result.total_verified_sats }} sats</dd><dt>Items</dt><dd>{{ result.verified_items_count }}</dd>
 <ng-container *ngIf="result.proof_type === 'merkle_inclusion'"><dt>In the list</dt><dd>{{ result.inclusion_verified ? 'Yes' : 'No' }}</dd><dt>Your balance</dt><dd>{{ result.included_liability_sats ?? 0 }} sats</dd><dt>Provider signature</dt><dd>{{ result.authenticated_root ? 'Confirmed' : 'Not confirmed' }}</dd></ng-container><dt>Coverage</dt><dd>Not established</dd></dl>
 <p *ngFor="let message of result.errors" class="text-danger">{{ message }}</p><p *ngFor="let warning of result.warnings" class="text-warning">{{ warning }}</p><code class="text-break">{{ result.attestation_digest }}</code></article></section>`})
export class ReservesVerifyComponent implements OnInit,OnDestroy {
 proofType:'bip127'|'merkle'='bip127'; proofJson=''; verifying=false; result:VerificationResult|null=null; error:string|null=null;
 private revision=0; private pending?:Subscription; private network?:Subscription;
 constructor(@Inject(ReservesApiService) private api:ReservesApiService,@Inject(ChangeDetectorRef) private cd:ChangeDetectorRef,@Inject(StateService) private state:StateService){}
 ngOnInit():void{this.network=this.state.networkChanged$.subscribe(()=>this.clear());this.loadSample();}
 ngOnDestroy():void{this.clear();this.network?.unsubscribe();}
 clear():void{this.revision++;this.pending?.unsubscribe();this.result=null;this.error=null;this.verifying=false;this.cd.markForCheck();}
 editProof(value:string):void{this.clear();this.proofJson=value;}
 setProofType(type:'bip127'|'merkle'):void{this.clear();this.proofType=type;this.loadSample();}
 get isSample():boolean{return (this.proofJson||'').trim()===this.sampleJson();}
 loadSample():void{this.clear();this.proofJson=this.sampleJson();}
 private sampleJson():string{return JSON.stringify(this.proofType==='bip127'?{expected_message:'Your provider and attestation date',transaction_hex:''}:{scheme:'universe-liability-sha256-v1',leaf:{account_id:'example-account',nonce:'00'.repeat(16),liability_sats:1000},merkle_root:'4722cfd8a94ac803d74c18b00d4e9903269db7ec3234ab859bdf49ca0a948faf',path:[],index:0},null,2);}
 verify():void{this.clear();let proof:any;try{proof=JSON.parse(this.proofJson);}catch{this.error='Check the proof format.';return;}const revision=this.revision;this.verifying=true;
 this.pending=this.api.verifyProof(this.proofType==='bip127'?{proof_type:'bip127',bip127_proof:proof}:{proof_type:'merkle_inclusion',merkle_proof:proof}).subscribe({next:value=>{if(revision!==this.revision)return;this.result=value;this.verifying=false;this.cd.markForCheck();},error:()=>{if(revision!==this.revision)return;this.error='Not available right now.';this.verifying=false;this.cd.markForCheck();}});}
}
