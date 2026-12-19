import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
@Component({selector:'app-lightning-resilience-mitigations',standalone:true,imports:[CommonModule,RouterModule,RelativeUrlPipe],template:`<div class="container-xl py-4"><h1 class="h2">Lightning fixes</h1><nav class="nav nav-pills gap-2 mb-4" aria-label="Lightning health pages"><a class="nav-link" [routerLink]="'/lightning/resilience' | relativeUrl">Overview</a><a class="nav-link" [routerLink]="'/lightning/resilience/htlcs' | relativeUrl">Slots</a><a class="nav-link" [routerLink]="'/lightning/resilience/onion-messages' | relativeUrl">Messages</a><a class="nav-link" [routerLink]="'/lightning/resilience/simulate' | relativeUrl">Test</a><a class="nav-link active" aria-current="page" [routerLink]="'/lightning/resilience/mitigations' | relativeUrl">Fixes</a></nav><p *ngIf="loading" role="status">Loading…</p><p *ngIf="loadError" role="status" class="text-muted">{{ loadError }}</p><p class="text-muted">Ways to protect channels from jamming.</p><div class="table-responsive" tabindex="0"><table class="table"><thead><tr><th>Fix</th><th>Type</th><th>Status</th><th>Link</th></tr></thead><tbody><tr *ngFor="let m of mitigations"><td>{{ m.name }}</td><td>{{ m.category }}</td><td>{{ m.status }}</td><td><a [href]="m.specification_url" target="_blank" rel="noopener noreferrer">Read more</a></td></tr></tbody></table></div></div>`})
export class LightningResilienceMitigationsComponent implements OnInit,OnDestroy {
 mitigations:any=[];loadError:string|null=null;loading=false;private subscription?:Subscription;
 constructor(@Inject(LightningResilienceApiService) private api:LightningResilienceApiService,@Inject(ChangeDetectorRef) private cdr:ChangeDetectorRef){}
 ngOnInit(){this.subscription=this.api.watch$(()=>this.api.getMitigations$(),[]).subscribe(s=>{this.mitigations=s.value;this.loadError=s.error;this.loading=s.loading;this.cdr.markForCheck();});}
 ngOnDestroy(){this.subscription?.unsubscribe();}
}
