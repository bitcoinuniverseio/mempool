import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { LiquidProofService, LiquidProofResult } from './liquid-proof.service';

/** The two assets whose decimals are fixed by the network. Any other amount stays in its smallest unit. */
const COINS: Record<string, string> = {
 '6f0279e9ed041c3d710a9f57d0c02928416460c4b722ae3457a11eec381c526d': 'L-BTC',
 '144c654344aa716d6f3abcc1ca90e5641e4e2a7f633bc09fe3baf64585819a49': 'tL-BTC',
};
/** An exact amount, without rounding: the numbers can be larger than JavaScript counts. */
export function liquidAmount(result: Pick<LiquidProofResult, 'assetId' | 'valueSat'>): { amount: string; coin: string } {
 const coin=COINS[result.assetId] ?? '', units=BigInt(result.valueSat);
 if(!coin)return {amount:units.toLocaleString('en-US'),coin};
 const rest=(units%100000000n).toString().padStart(8,'0').replace(/0+$/,'');
 return {amount:(units/100000000n).toLocaleString('en-US')+(rest?'.'+rest:''),coin};
}
/** What went wrong, in words that say what to do next. */
export function liquidProblem(reason: string): string {
 if(/^Unblinding failed/.test(reason))return $localize`:@@mempool.liquid.r-bad-key:This key does not open this payment.`;
 if(/^Rangeproof verification/.test(reason))return $localize`:@@mempool.liquid.r-bad-range:The proof of the amount does not fit this payment.`;
 if(/^Surjection proof verification/.test(reason))return $localize`:@@mempool.liquid.r-bad-token:The proof of the token does not fit the tokens that went in.`;
 if(/^Expected confidential/.test(reason))return $localize`:@@mempool.liquid.r-public:This amount is not hidden. It needs no key.`;
 if(/^(Invalid|Malformed|Missing|Provide|Input asset|Request|The unblinding request)/.test(reason)&&reason!=='Invalid verifier response.'&&reason!=='Invalid local verifier.')return $localize`:@@mempool.liquid.r-incomplete:Something is missing or cut off. Paste each part again. The key has 64 characters, 0 to 9 and a to f.`;
 return $localize`:@@mempool.liquid.r-failed:The check did not work. Try again.`;
}
@Component({
 selector:'app-liquid-unblind-workspace',templateUrl:'./liquid-unblind-workspace.component.html',
 styleUrls:['../product-page.scss','./liquid-unblind-workspace.component.scss'],standalone:true,imports:[RelativeUrlPipe,CommonModule,FormsModule,RouterModule],changeDetection:ChangeDetectionStrategy.OnPush,
})
export class LiquidUnblindWorkspaceComponent implements OnDestroy {
 blindingKey=''; outputHex=''; rangeproofHex=''; surjectionproofHex=''; inputGenerators=''; verifying=false; error:string|null=null; sample=false;
 readonly words={checking:$localize`:@@mempool.common.checking:Checking…`,reveal:$localize`:@@mempool.liquid.r-show:Show the amount`};
 readonly amountOf=liquidAmount;
 get says():string {return this.error?liquidProblem(this.error):'';}
 get complete():boolean {return [this.blindingKey,this.outputHex,this.rangeproofHex,this.surjectionproofHex,this.inputGenerators].every(value=>!!value.trim());}
 get touched():boolean {return [this.blindingKey,this.outputHex,this.rangeproofHex,this.surjectionproofHex,this.inputGenerators].some(value=>!!value);}
 private back=false;
 /** The form gives way to the answer and back, so the keyboard and the screen reader go along. */
 @ViewChild('answer') set answer(panel:ElementRef<HTMLElement>|undefined) {panel?.nativeElement.focus();}
 @ViewChild('key') set key(input:ElementRef<HTMLElement>|undefined) {if(input&&this.back){this.back=false;input.nativeElement.focus();}}
 again():void {this.back=true;this.clear();}
 private generation=0;
 private subscription:Subscription;
 private readonly resultSubject=new BehaviorSubject<LiquidProofResult|null>(null);
 readonly result$=this.resultSubject.asObservable();
 constructor(seo:SeoService,private proof:LiquidProofService,state:StateService,private cdr:ChangeDetectorRef) {
  seo.setTitle('Reveal a Liquid amount');
  this.subscription=state.networkChanged$.subscribe(()=>{this.clear();this.cdr.markForCheck();});
 }
 edited():void {this.generation++;this.verifying=false;this.error=null;this.sample=false;this.resultSubject.next(null);}
 clear():void {this.edited();this.blindingKey='';this.outputHex='';this.rangeproofHex='';this.surjectionproofHex='';this.inputGenerators='';}
 /** A real payment from a test network with a public test key. It goes through the same check as any other. */
 async example():Promise<void> {
  if(this.verifying)return;
  this.clear(); const generation=this.generation; this.verifying=true;
  try {
   const response=await fetch(new URL('resources/liquid-proof/example.json',document.baseURI));
   if(!response.ok)throw new Error('The example could not be loaded.');
   const data=await response.json();
   if(generation!==this.generation)return;
   this.blindingKey=data.blindingKey;this.outputHex=data.outputHex;this.rangeproofHex=data.rangeproofHex;this.surjectionproofHex=data.surjectionproofHex;this.inputGenerators=data.inputGenerators.join(' ');
  } catch(error){if(generation===this.generation){this.verifying=false;this.error='The example could not be loaded.';this.cdr.markForCheck();}return;}
  await this.unblind(true);
 }
 async unblind(sample=false):Promise<void> {
  if(this.verifying&&!sample)return;
  this.edited(); this.sample=sample; const generation=this.generation; this.verifying=true;
  const input={blindingKey:this.blindingKey.trim(),outputHex:this.outputHex.trim(),rangeproofHex:this.rangeproofHex.trim(),surjectionproofHex:this.surjectionproofHex.trim(),inputGenerators:this.inputGenerators.trim().split(/\s+/).filter(Boolean)};
  this.blindingKey='';
  try {const result=await this.proof.inspect(input);if(generation===this.generation)this.resultSubject.next(result);}
  catch(error){if(generation===this.generation)this.error=error instanceof Error?error.message:'Local proof verification failed.';}
  finally {input.blindingKey='';if(generation===this.generation){this.verifying=false;this.cdr.markForCheck();}}
 }
 ngOnDestroy():void {this.subscription.unsubscribe();this.clear();this.resultSubject.complete();}
}
