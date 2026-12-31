import { Component,Inject,OnInit,OnDestroy,ChangeDetectionStrategy,ChangeDetectorRef,Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { atomicToDisplay } from '../portfolio/shared/exact';
import { CoinsMadeComponent } from '../utxo-set/coins-made';
import { SUPPLY_STYLES,agesOf,kindsOf,share,sizesOf,tooOld,wide } from '../utxo-set/supply-look';
import { UtxoEvidenceService,UtxoEvidence } from '../utxo-set/utxo-evidence.service';

/** The coins that exist, how long they have rested, and which are too small to move. */
@Component({
  selector:'app-utxo-intelligence',standalone:true,imports:[CommonModule,RouterModule,RelativeUrlPipe,CoinsMadeComponent],changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
<div class="container-xl supply">
  <h1 i18n="@@mempool.coinset.coin-supply">Coin supply</h1>
  <app-coins-made *ngIf="bitcoin"></app-coins-made>
  <p *ngIf="loading && !bitcoin" class="quiet" role="status" i18n="@@mempool.common.loading">Loading…</p>
  <p *ngIf="loadError && !bitcoin" class="quiet" role="alert" i18n="@@mempool.common.off">Not available right now.</p>
  <p *ngIf="allUnavailable && bitcoin" class="quiet" role="status" i18n="@@mempool.coinset.the-coin-count-is-not-available-ri">The coin count is not available right now.</p>

  <ng-container *ngIf="!allUnavailable">
    <section *ngFor="let name of missing" class="card-box"><h2>{{ name }}</h2><p class="quiet" i18n="@@mempool.common.off">Not available right now.</p></section>
  </ng-container>

  <section *ngIf="cohorts" class="card-box">
    <h2 i18n="@@mempool.coinset.how-long-coins-have-rested">How long coins have rested</h2>
    <ng-container *ngTemplateOutlet="bars; context: { $implicit: ages(cohorts) }"></ng-container>
    <p class="quiet" i18n="@@mempool.coinset.part-of-all-bitcoins-in-this-count">Part of all bitcoins in this count, by when they last moved. {{ at(cohorts.block_height) }}</p>
    <details><summary i18n="@@mempool.coinset.by-size-and-address">By size and address</summary>
      <h3 i18n="@@mempool.supply.coin-size">Size of the coins</h3>
      <ng-container *ngTemplateOutlet="bars; context: { $implicit: sizes(cohorts) }"></ng-container>
      <h3 i18n="@@mempool.supply.kind">Kind of address</h3>
      <ng-container *ngTemplateOutlet="bars; context: { $implicit: kinds(cohorts) }"></ng-container>
    </details>
  </section>

  <section *ngIf="thresholds.length" class="card-box">
    <h2 i18n="@@mempool.coinset.too-small-to-spend">Too small to spend</h2>
    <ul class="bars"><li *ngFor="let t of thresholds"><span i18n="@@mempool.coinset.at-n-sat-vb">At {{ t.feerate_sats_vb | number }} sat/vB</span><b i18n="@@mempool.coinset.n-coins">{{ t.uneconomical_utxo_count | number }} coins</b><i aria-hidden="true"><em [style.width]="wide(t.percent_of_utxos)"></em></i></li></ul>
    <p class="quiet" i18n="@@mempool.coinset.moving-them-costs-more-than-they-a">Moving them costs more than they are worth. {{ at(thresholdsBlock ?? 0) }}</p>
    <details><summary i18n="@@mempool.common.details">Details</summary><p i18n="@@mempool.coinset.n-more-coins-have-a-cost-we-cannot">{{ thresholds[0].unknown_spend_cost_utxo_count | number }} more coins have a cost we cannot tell.</p></details>
  </section>

  <section *ngIf="transitions.length" class="card-box">
    <h2 i18n="@@mempool.coinset.new-and-spent-coins">New and spent coins</h2>
    <p class="key" aria-hidden="true"><i class="new"></i><ng-container i18n="@@mempool.coinset.new">New</ng-container><i></i><ng-container i18n="@@mempool.coinset.spent">Spent</ng-container></p>
    <ul class="flow"><li *ngFor="let t of transitions">
      <a [routerLink]="['/block' | relativeUrl, t.block_hash]">{{ t.height | number }}</a>
      <span><i class="new" aria-hidden="true" [style.width]="flow(t.created_count)"></i><b>{{ t.created_count | number }}<span class="visually-hidden" i18n="@@mempool.coinset.new2"> new</span></b></span>
      <span><i aria-hidden="true" [style.width]="flow(t.spent_count)"></i><b>{{ t.spent_count | number }}<span class="visually-hidden" i18n="@@mempool.coinset.spent2"> spent</span></b></span>
    </li></ul>
  </section>

  <section *ngIf="overview" class="card-box">
    <h2 i18n="@@mempool.coinset.latest-count">Latest count</h2>
    <ul class="tiles"><li><b>{{ btc(overview.total_amount_sats) }}</b>BTC</li><li><b>{{ overview.total_utxos | number }}</b><ng-container i18n="@@mempool.supply.w-coins">coins</ng-container></li><li><b>{{ overview.block_height | number }}</b><ng-container i18n="@@mempool.supply.w-block">block</ng-container></li></ul>
    <p class="quiet">{{ at(overview.block_height) }}</p>
    <details><summary i18n="@@mempool.common.details">Details</summary>
      <p *ngIf="reconciliation">{{ reconciliation.reconciled === true ? 'Counted twice, with the same result.' : 'Not counted a second time yet.' }}</p>
      <dl><dt i18n="@@mempool.supply.hash">Block hash</dt><dd>{{ overview.block_hash }}</dd><dt i18n="@@mempool.supply.print-all">Fingerprint of all coins</dt><dd>{{ overview.muhash }}</dd><dt i18n="@@mempool.coinset.counted">Counted</dt><dd>{{ overview.observed_at_utc | date:'d MMM y, HH:mm':'UTC' }} UTC</dd></dl>
      <p *ngFor="let disclosure of sourceDisclosures" class="from">{{ disclosure }}</p>
    </details>
  </section>

  <ng-template #bars let-rows><ul class="bars"><li *ngFor="let row of rows"><span>{{ row.name }}</span><b>{{ share(row.percent) }}</b><i aria-hidden="true"><em [style.width]="wide(row.percent)"></em></i></li></ul></ng-template>
</div>`,
  styles:[SUPPLY_STYLES,`
    h3 { font-size: 1.15rem; font-weight: 700; margin: 20px 0 12px; text-align: center; }
    details { margin-top: 12px; }
    details p { text-align: center; }
    .key { align-items: center; display: flex; gap: 8px; justify-content: center; }
    .key i { border-radius: 4px; height: 14px; width: 14px; }
    .key i:last-of-type { margin-left: 16px; }
    .key i, .flow i { background: var(--u-border-strong); }
    .key .new, .flow .new { background: var(--u-brand); }
    .flow { display: grid; gap: 16px; }
    .flow li { display: grid; gap: 4px; }
    .flow a { align-items: center; display: inline-flex; font-weight: 700; justify-self: start; min-height: 44px; }
    .flow li > span { align-items: center; display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr) 4.5rem; }
    .flow i { border-radius: var(--u-radius-sm); height: 14px; min-width: 3px; }
    .flow b { font-variant-numeric: tabular-nums; text-align: right; }
  `],
})
export class UtxoIntelligenceComponent implements OnInit,OnDestroy {
 overview:any=null;cohorts:any=null;thresholds:any[]=[];transitions:any[]=[];reconciliation:any=null;loading=false;loadError:string|null=null;states:Record<string,UtxoEvidence>={};private subscriptions:Subscription[]=[];
 private readonly sectionNames:Record<string,string>={overview:'Latest count',cohorts:'How long coins have rested',thresholds:'Too small to spend',reconciliation:'Second count',transitions:'New and spent coins'};
 /** Real bitcoins get the picture, which needs no count. A test network has none to show. */
 readonly bitcoin:boolean;
 readonly ages=agesOf;readonly sizes=sizesOf;readonly kinds=kindsOf;readonly share=share;readonly wide=wide;
 private busiest=1;
 private tip=0;
 thresholdsBlock:number|null=null;
 constructor(@Inject(UtxoEvidenceService) private api:UtxoEvidenceService,@Inject(ChangeDetectorRef) private cdr:ChangeDetectorRef,@Optional() @Inject(StateService) private state?:StateService){this.bitcoin=!!state&&(state.network||state.env?.ROOT_NETWORK||'mainnet')==='mainnet';}
 get sourceDisclosures():string[]{return Object.entries(this.states).flatMap(([key,state])=>state.kind==='available'&&state.message?[(this.sectionNames[key]??key)+': '+state.message]:[]);}
 get allUnavailable():boolean{const states=Object.values(this.states);return states.length>0&&states.every(state=>state.kind==='unavailable');}
 btc(sats:unknown):string{return typeof sats==='number'&&Number.isSafeInteger(sats)&&sats>=0?atomicToDisplay(String(sats),8):'Not reported';}
 /** Which block a count stands for, and how far Bitcoin has moved on since. */
 at(height:number):string{const behind=this.tip-height;return 'Counted at block '+height.toLocaleString('en-US')+(behind>0?', '+behind+(behind===1?' block ago.':' blocks ago.'):'.');}
 /** The parts to name as missing. The second count is only a detail of the first. */
 get missing():string[]{return Object.entries(this.states).filter(([key,state])=>key!=='reconciliation'&&state.kind==='unavailable').map(([key])=>this.sectionNames[key]);}
 /** Every bar on one scale, so a busy block looks busy. */
 flow(count:number):string{return wide(count/this.busiest*100);}
 ngOnInit(){
  const tip=this.state?.chainTip$?.subscribe(height=>{if(height>this.tip){this.tip=height;for(const key of Object.keys(this.states)){this.show(key,this.states[key]);}this.cdr.markForCheck();}});
  if(tip){this.subscriptions.push(tip);}
  for(const [key,path] of [['overview','overview'],['cohorts','cohorts'],['thresholds','economic-thresholds'],['reconciliation','reconciliation'],['transitions','spend-transitions']]){this.subscriptions.push(this.api.watch$('/api/v1/intelligence/utxo/'+path).subscribe(s=>{this.show(key,s);this.cdr.markForCheck();}));}
 }
 private show(key:string,answer:UtxoEvidence):void{
  const s:UtxoEvidence=answer.kind==='available'&&tooOld(answer.value,this.tip)?{kind:'unavailable',value:null,message:$localize`:@@mempool.common.off:Not available right now.`}:answer;
  this.states[key]=s;
  switch(key){
   case 'overview':this.overview=s.value;this.loading=s.kind==='loading';this.loadError=s.kind==='unavailable'?s.message:null;break;
   case 'cohorts':this.cohorts=s.value;break;
   case 'thresholds':this.thresholds=s.value?.thresholds??[];this.thresholdsBlock=s.value?.block_height??null;break;
   case 'reconciliation':this.reconciliation=s.value;break;
   case 'transitions':this.transitions=s.value?.transitions??[];this.busiest=Math.max(1,...this.transitions.flatMap(t=>[t.created_count,t.spent_count]));
  }
 }
 ngOnDestroy(){this.subscriptions.forEach(s=>s.unsubscribe());}
}
