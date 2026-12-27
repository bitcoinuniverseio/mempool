import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RgbResult, RgbValidationService } from './rgb-validation.service';
@Component({selector:'app-rgb-studio',templateUrl:'./rgb-studio.component.html',styleUrls:['../product-page.scss','./rgb-studio.component.scss'],standalone:true,imports:[FactListComponent,CommonModule,FormsModule],changeDetection:ChangeDetectionStrategy.OnPush})
export class RgbStudioComponent implements OnDestroy {
 over=false;
 readonly say={file:$localize`:@@mempool.rgb.file:The file you were sent`,checking:$localize`:@@mempool.common.checking:Checking…`};
 readonly marks:Record<RgbResult['status'],string>={valid:'M15 25l6 6 12-14',warnings:'M24 13v14M24 34v.01',invalid:'M17 17l14 14M31 17 17 31',unresolved:'M18 19c0-8 12-8 12 0 0 5-6 5-6 9M24 34v.01',malformed:'M17 17l14 14M31 17 17 31'};
 readonly words:Record<RgbResult['status'],{title:string;next:string}>={
  valid:{title:$localize`:@@mempool.rgb.valid:The history is right`,next:$localize`:@@mempool.rgb.valid-next:Every step in this file follows the rules of its token.`},
  warnings:{title:$localize`:@@mempool.rgb.warnings:The history is right, with a warning`,next:$localize`:@@mempool.rgb.warnings-next:Read the details before you accept it.`},
  invalid:{title:$localize`:@@mempool.rgb.invalid:Do not accept this file`,next:$localize`:@@mempool.rgb.invalid-next:It breaks the rules of its token, or it was made for another Bitcoin network.`},
  unresolved:{title:$localize`:@@mempool.rgb.unresolved:We cannot tell`,next:$localize`:@@mempool.rgb.unresolved-next:The check did not finish. Do not accept the file yet.`},
  malformed:{title:$localize`:@@mempool.rgb.malformed:We cannot read this file`,next:$localize`:@@mempool.rgb.malformed-next:Choose the transfer file from your RGB wallet, up to 2 MB.`},
 };
 private back=false;
 /** The form gives way to the answer and back, so the keyboard and the screen reader go along. */
 @ViewChild('answer') set answer(panel:ElementRef<HTMLElement>|undefined) {panel?.nativeElement.focus();}
 @ViewChild('pick') set pick(input:ElementRef<HTMLElement>|undefined) {if(input&&this.back){this.back=false;input.nativeElement.focus();}}
 /** Only reasons that a person can act on. What the engine says stays under Details. */
 plain(reason?:string):string {
  switch(reason){
   case 'File is over 2 MB.': return $localize`:@@mempool.rgb.too-big:This file is over 2 MB.`;
   case 'The check took too long.': return $localize`:@@mempool.rgb.too-long:It took too long.`;
   case 'This file has too many transactions.': return $localize`:@@mempool.rgb.too-many:The file has too many transactions for this page.`;
   case 'This browser cannot check RGB files.': return $localize`:@@mempool.rgb.browser:This browser cannot check RGB files. Try another one.`;
   default: return '';
  }
 }
 another():void {this.back=true;this.consignmentHex='';this.invalidate();}
 async drop(event:DragEvent):Promise<void> {event.preventDefault();this.over=false;if(!this.loading)await this.take(event.dataTransfer?.files?.[0]);}
 consignmentHex=''; result:RgbResult|null=null; loading=false; private attempt=0;private request?:Subscription;private networkSub:Subscription;
 constructor(private seo:SeoService,private validator:RgbValidationService,private state:StateService,private cdr:ChangeDetectorRef){seo.setTitle('RGB');this.networkSub=state.networkChanged$.subscribe(()=>this.invalidate());}
 invalidate():void{this.attempt++;this.request?.unsubscribe();this.result=null;this.loading=false;this.cdr.markForCheck();}
 async importFile(event:Event):Promise<void> {const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';await this.take(file);}
 private async take(file?:File):Promise<void> {
  if(!file)return;
  this.invalidate();this.consignmentHex='';const attempt=this.attempt;
  if(file.size>2_000_000){this.result={status:'malformed',reason:'File is over 2 MB.'};this.cdr.markForCheck();return;}
  this.loading=true;this.cdr.markForCheck();
  try {
   const bytes=new Uint8Array(await file.arrayBuffer());
   if(attempt!==this.attempt)return;
   const text=new TextDecoder().decode(bytes);
   this.consignmentHex=text.startsWith('-----BEGIN RGB CONSIGNMENT-----')?text:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
   if(!this.consignmentHex.trim()){this.loading=false;this.result={status:'malformed',reason:'Could not read the file.'};this.cdr.markForCheck();return;}
   this.validate();
  } catch{if(attempt===this.attempt){this.loading=false;this.result={status:'malformed',reason:'Could not read the file.'};this.cdr.markForCheck();}}
 }
 validate():void{this.invalidate();const input=this.consignmentHex.trim();if(!input)return;if(input.length>4_000_000){this.result={status:'malformed',reason:'File is over 2 MB.'};return;}const attempt=this.attempt,network=this.state.network;this.loading=true;this.request=this.validator.validate(input).subscribe({next:result=>{if(attempt!==this.attempt||input!==this.consignmentHex.trim()||network!==this.state.network)return;this.result=result;this.loading=false;this.cdr.markForCheck();},error:()=>{if(attempt===this.attempt){this.result={status:'unresolved',reason:'Could not finish the check.'};this.loading=false;this.cdr.markForCheck();}}});}
 ngOnDestroy():void{this.invalidate();this.networkSub.unsubscribe();}
}
