import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
@Component({selector:'app-collaborative-privacy-inspect',standalone:true,imports:[CommonModule,FormsModule,RouterModule,RelativeUrlPipe],template:`
<div class="container-xl py-4">
<h1>Check a CoinJoin</h1>
<a [routerLink]="'/privacy/collaborative' | relativeUrl">Back to Overview</a>
<label>Transaction ID or Hex<input class="form-control" [(ngModel)]="txid" (ngModelChange)="clear()"></label>
<button class="btn btn-secondary" (click)="inspect()">Inspect Privacy Metrics</button>
<hr><h2>Verify public protocol package</h2>
<p>Public data only. Never paste keys or wallet secrets.</p>
<label>Public package JSON<textarea class="form-control" [(ngModel)]="packageText" (ngModelChange)="clear()" rows="8"></textarea></label>
<button class="btn btn-primary" (click)="verifyPackage()" [disabled]="inspecting">{{inspecting?'Checking package…':'Verify Public Package'}}</button>
<p class="text-muted mt-3" role="status" *ngIf="loadError">{{loadError}}</p>
</div>`})
export class CollaborativePrivacyInspectComponent implements OnInit, OnDestroy {
 txid=''; packageText=''; inspecting=false; analysisResult:any=null; loadError:string|null=null;
 private request?:Subscription; private networkSub?:Subscription;
 constructor(private api:CollaborativePrivacyApiService) {}
 ngOnInit():void {this.networkSub=this.api.networkChanged$.subscribe(()=>this.clear());}
 ngOnDestroy():void {this.networkSub?.unsubscribe();this.clear();this.packageText='';}
 clear():void {this.request?.unsubscribe();this.inspecting=false;this.analysisResult=null;this.loadError=null;}
 inspect():void {this.clear();this.loadError='Privacy analysis is not available right now.';}
 verifyPackage():void {
  this.clear(); let payload:any;
  try {if(this.packageText.length>262144) throw new Error();payload=JSON.parse(this.packageText);
   if(!payload || typeof payload!=='object' || Array.isArray(payload) || typeof payload.protocol!=='string' || !payload.protocol.trim() || payload.protocol.length>128) throw new Error();
  } catch {this.loadError='Enter a JSON object with a protocol name.';return;}
  this.inspecting=true;
  this.request=this.api.verifyPublicPackage$(payload).subscribe({next:()=>{this.inspecting=false;this.loadError='This package could not be verified.';},error:err=>{
   this.inspecting=false; this.loadError=err?.status===503?'Package checks are unavailable right now.':err?.status===400?'Public package input was rejected.':'Package check failed. Try again.';
  }});
 }
}
