import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, Optional, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ZcashScannerService, ZcashScanResult } from './zcash-scanner.service';
import { ZCASH_SCANNER_SAMPLES } from './zcash-scanner-samples';
import { resolveChainNetwork } from '../chain-network';
import { UniverseApiService } from '../universe-api.service';
import { looksSecretLike } from '../command-center/command-candidates';

const KEY_KINDS = [
 { type: 'unified-full', name: $localize`:@@mempool.zkey-say.full-viewing-key:Full viewing key`, mainnet: /^uview1/, testnet: /^uviewtest1/ },
 { type: 'unified-incoming', name: $localize`:@@mempool.zkey-say.incoming-viewing-key:Incoming viewing key`, mainnet: /^uivk1/, testnet: /^uivktest1/ },
 { type: 'sapling-extended-full', name: $localize`:@@mempool.zkey-say.sapling-viewing-key:Sapling viewing key`, mainnet: /^zxviews1/, testnet: /^zxviewtestsapling1/ },
 { type: 'sapling-incoming-hex', name: $localize`:@@mempool.zkey-say.sapling-incoming-key:Sapling incoming key`, mainnet: /^[0-9a-f]{64}$/i, testnet: null },
 { type: 'orchard-incoming-hex', name: $localize`:@@mempool.zkey-say.orchard-incoming-key:Orchard incoming key`, mainnet: /^[0-9a-f]{128}$/i, testnet: null },
] as const;

/** What a pasted key says about itself. Raw hex keys do not name a network. */
export function recogniseKey(text: string): { type: string; network: 'mainnet' | 'testnet' | null } | null {
 const key = text.trim();
 for (const kind of KEY_KINDS) {
  if (kind.testnet?.test(key)) { return { type: kind.type, network: 'testnet' }; }
  if (kind.mainnet.test(key)) { return { type: kind.type, network: kind.testnet ? 'mainnet' : null }; }
 }
 return null;
}

/** Whole and decimal parts from the exact text, so no digit is lost. */
export function exactZec(zatoshis: string): string {
 if (!/^\d+$/.test(zatoshis)) { return 'Unknown'; }
 const digits = zatoshis.padStart(9, '0');
 const whole = digits.slice(0, -8).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
 const part = digits.slice(-8).replace(/0+$/, '');
 return part ? whole + '.' + part : whole;
}

@Component({selector:'app-zcash-viewing-key-workspace',templateUrl:'./zcash-viewing-key-workspace.component.html',styleUrls:['../product-page.scss','./zcash-viewing-key-workspace.component.scss'],standalone:true,imports: [FactListComponent, RelativeUrlPipe,CommonModule,FormsModule,RouterModule],changeDetection:ChangeDetectionStrategy.OnPush})
export class ZcashViewingKeyWorkspaceComponent implements OnInit,OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    findMyPayments: $localize`:@@mempool.zkey-say.find-my-payments:Find my payments`,
  };
  receivedIn(count: number): string { return count === 1 ? $localize`:@@mempool.zkey-say.in-one:Received in 1 payment` : $localize`:@@mempool.zkey-say.in:Received in ${count.toLocaleString('en-US')}:n: payments`; }
 viewingKey='';keyType='unified-full';network='mainnet';mode='owned-blocks';startHeight=2500000;blockCount=1;artifactInput='[]';scanning=false;error:string|null=null;
 private resultSubject=new BehaviorSubject<ZcashScanResult|null>(null);readonly result$=this.resultSubject.asObservable();
 private active?:{promise:Promise<ZcashScanResult>;cancel:()=>void};private abort?:AbortController;private generation=0;private networkSubscription:Subscription;
 resume:{hash:string;height:number}|null=null;
 readonly keyKinds=KEY_KINDS;readonly zec=exactZec;touched=false;spendingKey=false;private tipSubscription?:Subscription;
 constructor(seo:SeoService,private scanner:ZcashScannerService,private cdr:ChangeDetectorRef,state:StateService,@Optional() private api:UniverseApiService|null=null){seo.setTitle($localize`:@@mempool.zkey-say.private-zcash-view:Private Zcash view`);const resolved=resolveChainNetwork('zcash','mainnet',state.env);this.network=resolved.network??'';this.error=resolved.reason?resolved.reason+' Choose a Zcash network before scanning.':null;this.networkSubscription=state.networkChanged$.subscribe(()=>this.clear());}
 /** Start with the newest blocks, unless a person already chose where to look. */
 ngOnInit():void{
  const network=this.network;
  this.tipSubscription=this.api?.getChainStatus$('zcash').subscribe({next:row=>{
   const tip=Number(row?.tip?.heightAtomic);
   if(this.touched||this.scanning||this.network!==network||!Number.isSafeInteger(tip)||tip<10)return;
   this.blockCount=10;this.startHeight=tip-9;this.cdr.markForCheck();
  },error:()=>{/* The block fields keep their values and can be filled in by hand. */}});
 }
 get keyName():string{return KEY_KINDS.find(kind=>kind.type===this.keyType)?.name??$localize`:@@mempool.zkey-say.viewing-key:Viewing key`;}
 keyChanged(text:string):void{
  const key=(text||'').trim(),found=recogniseKey(key);
  if(found){this.keyType=found.type;if(found.network)this.network=found.network;}
  // The shared check also refuses viewing keys, because no search needs one. This page does.
  this.spendingKey=/^secret-/.test(key)||!found&&looksSecretLike(key);
  this.clear();
 }
 /** The scanner's own words are for logs; a person needs to know what to do. */
 get message():string{
  const error=this.error??'';
  if(/^Viewing key exceeds/.test(error))return $localize`:@@mempool.zkey-say.this-key-could-not-be-read-check-it:This key could not be read. Check it, or pick its type in Options.`;
  if(/scanner (artifact|failed|allocation|attempted)|Unexpected scanner/i.test(error))return $localize`:@@mempool.zkey-say.the-search-could-not-run-reload-the:The search could not run. Reload the page and try again.`;
  if(/source|unavailable|fetch|network ?error|abort/i.test(error))return $localize`:@@mempool.zkey-say.zcash-blocks-are-not-available-right:Zcash blocks are not available right now.`;
  if(/30 seconds|memory|limit/i.test(error))return $localize`:@@mempool.zkey-say.that-was-too-much-at-once-try-fewer:That was too much at once. Try fewer blocks.`;
  if(/key/i.test(error))return $localize`:@@mempool.zkey-say.this-key-could-not-be-read-check-it:This key could not be read. Check it, or pick its type in Options.`;
  return error;
 }
 clear(resetResume=true){this.generation++;this.active?.cancel();this.abort?.abort();this.scanning=false;this.error=null;this.resultSubject.next(null);if(resetResume)this.resume=null;this.cdr.markForCheck();}
 clearKey(){const sample=this.isSample;this.clear();this.viewingKey='';this.spendingKey=false;if(sample){this.keyType='unified-full';this.mode='owned-blocks';this.artifactInput='[]';}}
 get isSample():boolean{const key=(this.viewingKey||'').trim(),artifact=(this.artifactInput||'').trim();return (['sapling','orchard'] as const).some(pool=>{const sample=ZCASH_SCANNER_SAMPLES[pool];return key===sample.viewing_key&&this.mode===sample.mode&&artifact===JSON.stringify(sample.outputs,null,2);});}
 loadSample(pool:'sapling'|'orchard'){this.clear();this.spendingKey=false;const sample=ZCASH_SCANNER_SAMPLES[pool];this.network=sample.network;this.mode=sample.mode;this.keyType=sample.key_type;this.viewingKey=sample.viewing_key;this.artifactInput=JSON.stringify(sample.outputs,null,2);}
 async scan(resuming=false){
  const prior=resuming?this.resume:null;this.clear(false);this.resume=null;
  if(!this.viewingKey.trim()){this.error='A supported viewing key is required.';return;}
  if(this.network!=='mainnet'&&this.network!=='testnet'){this.error='Choose a Zcash network before scanning.';return;}
  if(resuming&&!prior){this.error='No verified interval checkpoint is available.';return;}
  const generation=this.generation;this.scanning=true;
  const key={viewing_key:this.viewingKey.trim(),key_type:this.keyType,network:this.network};
  try{
   let request:any;
   if(this.mode==='compact-artifact'){
    if(this.artifactInput.length>1000000)throw new Error('Compact artifact exceeds 1 MB.');
    const outputs=JSON.parse(this.artifactInput);if(!Array.isArray(outputs))throw new Error('Compact outputs must be a JSON array.');
    request={...key,mode:'compact-artifact',outputs};
   }else{
    if(!Number.isInteger(this.blockCount)||this.blockCount<1||this.blockCount>10)throw new Error('Choose 1 to 10 blocks.');
    this.active=this.scanner.run({...key,mode:'compact-artifact',outputs:[]});await this.active.promise;if(generation!==this.generation)return;
    const start=prior?.height??this.startHeight;this.abort=new AbortController();
    const timer=setTimeout(()=>this.abort?.abort(),30000);
    let batch:any;try{batch=await this.scanner.publicBlocks(this.network,start,start+this.blockCount-1,prior?.hash,this.abort.signal);}finally{clearTimeout(timer);}
    if(generation!==this.generation)return;
    request={...batch,...key};this.startHeight=start;
   }
   this.active=this.scanner.run(request);const result=await this.active.promise;
   if(generation!==this.generation)return;
   this.resultSubject.next(result);
   if(result.mode==='owned-blocks'&&result.last_hash&&result.next_height)this.resume={hash:result.last_hash,height:result.next_height};
  }catch(error){if(generation===this.generation){this.error=error instanceof SyntaxError?'Invalid compact artifact JSON.':(error as Error).message;this.resultSubject.next(null);this.resume=null;}}
  finally{key.viewing_key='';if(generation===this.generation){this.scanning=false;this.cdr.markForCheck();}}
 }
 ngOnDestroy(){this.clearKey();this.networkSubscription.unsubscribe();this.tipSubscription?.unsubscribe();this.resultSubject.complete();}
}
