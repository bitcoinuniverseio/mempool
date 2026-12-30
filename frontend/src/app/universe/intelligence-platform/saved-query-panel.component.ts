import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, OnChanges, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { OwnerKeyService } from './owner-key.service';
import { IntelligenceApiService } from './intelligence-api.service';
@Component({selector:'app-saved-query-panel',standalone:true,imports:[CommonModule,FormsModule],template:`
<section class="card mb-4"><div class="card-header"><h2 class="h5">Saved queries</h2></div><div class="card-body">
<p class="small">Saved queries are stored on our server.</p>
<label for="savedQueryTitle">Title</label><input id="savedQueryTitle" class="form-control" [(ngModel)]="title" (ngModelChange)="cancelSave()" maxlength="128">
<button class="btn btn-secondary mt-2" (click)="save()" [disabled]="busy || !title.trim() || !sql.trim()">Save query</button>
<button class="btn btn-outline-secondary mt-2" (click)="read(false)" [disabled]="busy">Show saved</button>
<p class="text-warning" *ngIf="error">{{ error }}</p><p *ngIf="notice">{{ notice }}</p>
<ul><li *ngFor="let row of rows"><button class="btn btn-link" (click)="load.emit(row.sql)">{{ row.title }}</button></li></ul>
<button *ngIf="cursor" class="btn btn-outline-secondary" (click)="read(true)" [disabled]="busy">Show more</button>
<p *ngIf="complete">No more saved queries.</p>
</div></section>`,styles:[`.btn, .form-control { min-height: 48px; } .btn { margin-right: 8px; }`]})
export class SavedQueryPanelComponent implements OnInit,OnDestroy,OnChanges {
 @Input() sql='';@Output() load=new EventEmitter<string>();title='';rows:any[]=[];cursor:string|null=null;complete=false;busy=false;error:string|null=null;notice:string|null=null;
 private request?:Subscription;private saving?:Subscription;private context=new Subscription();private version=0;private destroyed=false;
 constructor(private api:IntelligenceApiService,private state:StateService,private owner:OwnerKeyService,private cdr:ChangeDetectorRef){}
 ngOnInit():void {this.context.add(this.state.networkChanged$?.subscribe(()=>this.reset()));this.context.add(this.owner.key$.subscribe(()=>this.reset()));}
 ngOnChanges():void {this.cancelSave();}
 cancelSave():void {this.saving?.unsubscribe();this.notice=null;this.busy=false;}
 private reset():void {this.version++;this.request?.unsubscribe();this.cancelSave();this.rows=[];this.cursor=null;this.complete=false;this.error=null;this.cdr.markForCheck();}
 private authorized():boolean {if(this.owner.key)return true;this.error='Add an API key in the developer page first.';return false;}
 read(more=false):void {
  if(!this.authorized())return;const cursor=more?this.cursor:undefined;if(more&&!cursor)return;this.request?.unsubscribe();this.saving?.unsubscribe();const version=this.version;this.busy=true;this.error=null;
  if(!more){this.rows=[];this.cursor=null;this.complete=false;}
  this.request=this.api.getSavedQueryPage$(cursor??undefined).subscribe({next:page=>{
   if(this.destroyed||version!==this.version)return;
   const id=/^[0-9a-f-]{36}$/i;
   if(!Array.isArray(page?.saved_queries)||page.saved_queries.length>100||typeof page.complete!=='boolean'||page.next_cursor!==null&&(typeof page.next_cursor!=='string'||!id.test(page.next_cursor))||page.complete!==(page.next_cursor===null)||page.saved_queries.some((row:any)=>!row||typeof row.sql!=='string'||typeof row.title!=='string'||typeof row.query_id!=='string'||!id.test(row.query_id))){this.error=$localize`:@@mempool.common.off:Not available right now.`;this.busy=false;this.cdr.markForCheck();return;}
   this.rows=more?[...this.rows,...page.saved_queries]:page.saved_queries;this.cursor=page.next_cursor;this.complete=page.complete;this.busy=false;this.cdr.markForCheck();
  },error:()=>{this.error=$localize`:@@mempool.common.off:Not available right now.`;this.busy=false;this.cdr.markForCheck();}});
 }
 save():void {
  if(!this.authorized())return;const title=this.title.trim(),sql=this.sql,version=this.version;if(!title||!sql.trim())return;this.request?.unsubscribe();this.saving?.unsubscribe();this.busy=true;this.error=null;this.notice=null;
  this.saving=this.api.saveQuery$(title,sql).subscribe({next:row=>{if(this.destroyed||version!==this.version||sql!==this.sql||title!==this.title.trim())return;this.busy=false;if(row?.title!==title||row?.sql!==sql||typeof row?.query_id!=='string')this.error='Save did not match. Try again.';else this.notice='Saved.';this.cdr.markForCheck();},error:()=>{this.busy=false;this.error='Could not save. Try again.';this.cdr.markForCheck();}});
 }
 ngOnDestroy():void {this.destroyed=true;this.version++;this.request?.unsubscribe();this.saving?.unsubscribe();this.context.unsubscribe();}
}
