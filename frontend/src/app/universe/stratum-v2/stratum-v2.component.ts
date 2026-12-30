import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BehaviorSubject, Observable, Subscription, distinctUntilChanged, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { MiningWayComponent } from '@app/universe/mining-decentralized/mining-look';
import { Sv2ConfiguredSource, Sv2Family, Sv2Page } from './stratum-v2.types';
import { appendSv2Page, configuredSv2Profile, validateSv2Page } from './stratum-v2.evidence';
interface Panel { items:any[]; page?:Sv2Page<any>; pending:boolean; error?:string; restartRequired?:boolean; }
interface View { kind:'loading'|'ready'|'error'; configured?:Sv2ConfiguredSource; message?:string; panels:Record<Sv2Family,Panel>; }
const empty=():Record<Sv2Family,Panel>=>({roles:{items:[],pending:false},templates:{items:[],pending:false},declarations:{items:[],pending:false}});
@Component({selector:'app-stratum-v2',templateUrl:'./stratum-v2.component.html',styleUrls:['../product-page.scss'],styles:['.wide { overflow-x: auto; } td small { display: block; } .test-data { margin-bottom: 24px; } summary { cursor: pointer; font-weight: 700; min-height: 44px; padding-block: 10px; }'],standalone:true,imports:[CommonModule,MiningWayComponent],changeDetection:ChangeDetectionStrategy.OnPush})
export class StratumV2Component implements OnInit,OnDestroy {
 private scope?:Subscription;private reads=new Map<Sv2Family,Subscription>();private revision=0;private destroyed=false;
 private readonly state=new BehaviorSubject<View>({kind:'loading',panels:empty()});readonly vm$:Observable<View>=this.state.asObservable();readonly families:Sv2Family[]=['roles','templates','declarations'];
 constructor(private api:UniverseApiService,private seo:SeoService,private network:StateService){this.seo.setTitle('Stratum V2');}
 ngOnInit():void{this.scope=this.network.networkChanged$.pipe(startWith(this.network.network),distinctUntilChanged()).subscribe(()=>this.reset());}
 private reset():void{this.revision++;this.reads.forEach(s=>s.unsubscribe());this.reads.clear();try{const configured=configuredSv2Profile(this.network.env.SV2_SOURCE_PROFILE);this.state.next({kind:'loading',configured,panels:empty()});for(const family of this.families)this.load(family);}catch(e){this.state.next({kind:'error',message:$localize`:@@mempool.common.off:Not available right now.`,panels:empty()});}}
 load(family:Sv2Family,more=false):void{
  const current=this.state.value,panel=current.panels[family];if(this.destroyed||!current.configured||panel.pending||more&&(!panel.page?.nextCursor||panel.restartRequired))return;
  this.reads.get(family)?.unsubscribe();
  const revision=this.revision,cursor=more?panel.page!.nextCursor!:undefined;
  this.update(family,{...panel,pending:true,error:undefined,restartRequired:false,...(!more?{items:[],page:undefined}:{})});
  const read=this.api.getStratumV2Page$(family,cursor).subscribe({next:value=>{if(this.destroyed||revision!==this.revision)return;try{const page=validateSv2Page(value,current.configured!,family);const items=more?appendSv2Page(panel.page!,page,panel.items,family):page.items;
   if(!more&&(page.nextCursor===null?items.length!==page.total:items.length>=page.total))throw new Error('The retained SV2 count does not close.');
   this.update(family,{items,page,pending:false});}catch(e){this.update(family,{...this.state.value.panels[family],pending:false,error:'The data changed. Reload this list.',restartRequired:true});}},error:error=>{if(this.destroyed||revision!==this.revision)return;this.update(family,{...this.state.value.panels[family],pending:false,error:error?.status===409?'The data changed. Reload this list.':'Not available right now. Try again.',restartRequired:error?.status===409});}});
  this.reads.set(family,read);
 }
 private update(family:Sv2Family,panel:Panel):void{const panels={...this.state.value.panels,[family]:panel};const values=Object.values(panels);const kind=values.some(p=>p.page)?'ready':values.some(p=>p.pending)?'loading':values.some(p=>p.error)?'error':'loading';this.state.next({...this.state.value,panels,kind});}
  readonly titles: Record<Sv2Family, string> = {
    roles: $localize`:@@mempool.sv2.roles:Roles`,
    templates: $localize`:@@mempool.sv2.templates:Block templates`,
    declarations: $localize`:@@mempool.sv2.jobs:Declared jobs`,
  };
  readonly states: Record<string, string> = {
    observed: $localize`:@@mempool.sv2.online:Answering`,
    unavailable: $localize`:@@mempool.sv2.off:No answer`,
    'observed-current': $localize`:@@mempool.sv2.now:Current`,
    'unverified-history': $localize`:@@mempool.sv2.old:Older, not checked`,
  };
  /** What was seen on the wire is told apart from what is only set up. */
  way(link: { protocol: string, security: string, evidence: string }): string {
    const name = [link.protocol, link.security].filter((word) => word !== 'unknown').join(', ');
    return !name || link.evidence.startsWith('observed') ? name : $localize`:@@mempool.sv2.set:${name}:name:, not seen in use`;
  }
  shown(count: number, all: number): string { return count === all ? count.toLocaleString('en-US') : $localize`:@@mempool.sv2.some:${count.toLocaleString('en-US')}:n: of ${all.toLocaleString('en-US')}:all:`; }
  /** Whole hours or minutes; nothing when the source did not say. */
  lasted(seconds: string | null): string {
    if (seconds === null || seconds === undefined) { return ''; }
    const minutes = Math.floor(Number(seconds) / 60), hours = Math.floor(minutes / 60);
    return hours ? $localize`:@@mempool.sv2.hours:${hours}:n: h` : $localize`:@@mempool.sv2.minutes:${minutes}:n: min`;
  }
 ngOnDestroy():void{this.destroyed=true;this.revision++;this.scope?.unsubscribe();this.reads.forEach(s=>s.unsubscribe());this.reads.clear();}
}
