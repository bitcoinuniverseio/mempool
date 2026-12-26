// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule,platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { afterEach,beforeAll,describe,expect,it } from 'vitest';
import { BehaviorSubject,of,Subject } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { WebsocketService } from '@app/services/websocket.service';
import { UtxoSetComponent } from './utxo-set.component';
import { UtxoEvidenceService } from './utxo-evidence.service';
import { checkedUtxoEvidence } from './utxo-evidence';
import { UtxoIntelligenceComponent } from '../intelligence-platform/utxo-intelligence.component';
// @ts-ignore plain JavaScript, shared with the page check
import { intelligenceFixtures } from '../../../../../scripts/universe/visual-qa/intelligence-fixtures.mjs';
describe('Actual UTXO checkpoint template, controlled observations',()=>{
 beforeAll(()=>TestBed.initTestEnvironment(BrowserDynamicTestingModule,platformBrowserDynamicTesting()));
 afterEach(()=>TestBed.resetTestingModule());
 it('renders one satoshi, actual reported checkpoint and limited source disclosure',()=>{
  const response={network:'signet',total:1,checkpoints:[{network:'signet',blockHeight:1,blockHash:'cd'.repeat(32),muhashHex:'ab'.repeat(32),totalTxOuts:1,totalAmountSats:'1',bogoSize:'90',verifiedAtTimestamp:1791158400}]};
  const api={watch$:(path:string)=>{if(!path.endsWith('checkpoints'))return of({kind:'unavailable',value:null,message:'Controlled unavailable source.'});const checked=checkedUtxoEvidence(path,response,'signet');return of({kind:'available',value:checked.value,message:checked.disclosure});}};
  TestBed.configureTestingModule({providers:[provideRouter([]),{provide:StateService,useValue:{network:'',env:{ROOT_NETWORK:'signet'}}},{provide:SeoService,useValue:{setTitle(){}}},{provide:UtxoEvidenceService,useValue:api}]});
  TestBed.overrideComponent(UtxoSetComponent,{set:{template:readFileSync('src/app/universe/utxo-set/utxo-set.component.html','utf8'),styles:[],styleUrls:[]}});
  const fixture=TestBed.createComponent(UtxoSetComponent);fixture.detectChanges();expect(fixture.nativeElement.textContent).toContain('0.00000001');expect(fixture.nativeElement.textContent).toContain(response.checkpoints[0].blockHash);expect(fixture.nativeElement.textContent).toContain('From signet');expect(fixture.nativeElement.textContent).toContain('Not yet checked by an independent source');fixture.destroy();
 });
 it('keeps available metadata informational, then clears the checkpoint and alerts only on unavailable evidence',()=>{
  const observations=new Subject<any>(),disclosure='From signet checkpoint. Not yet checked by an independent source.';
  const api={watch$:(path:string)=>path.endsWith('/overview')?observations:of({kind:'unavailable',value:null,message:'Controlled unavailable projection.'})};
  TestBed.configureTestingModule({providers:[provideRouter([]),{provide:StateService,useValue:{network:'',env:{ROOT_NETWORK:'signet'}}},{provide:UtxoEvidenceService,useValue:api}]});
  const fixture=TestBed.createComponent(UtxoIntelligenceComponent);fixture.detectChanges();
  const observation={network:'signet',block_height:102,block_hash:'cd'.repeat(32),total_utxos:1,total_amount_sats:1,muhash:'ab'.repeat(32),observed_at_utc:'2026-10-05T00:00:00.000Z',scope:'Controlled owned checkpoint; no source attestation.',dormant_10yr_sats:null};
  observations.next({kind:'available',value:observation,message:disclosure});fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Latest count');expect(fixture.nativeElement.textContent).toContain(disclosure);expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(0);
  observations.next({kind:'loading',value:null,message:null});fixture.detectChanges();expect(fixture.nativeElement.textContent).not.toContain('Latest count');expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(0);
  observations.next({kind:'unavailable',value:null,message:'Controlled source is unavailable.'});fixture.detectChanges();expect(fixture.nativeElement.textContent).not.toContain(disclosure);expect(fixture.nativeElement.textContent).not.toContain('Latest count');expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Not available right now.');
  observations.next({kind:'available',value:observation,message:disclosure});fixture.detectChanges();expect(fixture.nativeElement.textContent).toContain('Latest count');expect(fixture.nativeElement.querySelectorAll('[role="alert"]').length).toBe(0);fixture.destroy();expect(observations.observed).toBe(false);
 });
 it('names the block of every count, and calls a missing or old count not available',()=>{
  const answers=(path:string)=>intelligenceFixtures['GET '+path],tip=new BehaviorSubject(887412);let gone='';
  const api={watch$:(path:string)=>of(path.endsWith(gone||'none')?{kind:'unavailable',value:null,message:'x'}:{kind:'available',value:answers(path),message:null})};
  const open=()=>{TestBed.resetTestingModule();TestBed.configureTestingModule({providers:[provideRouter([]),{provide:StateService,useValue:{network:'',env:{ROOT_NETWORK:'mainnet'},chainTip$:tip,networkChanged$:new Subject()}},{provide:WebsocketService,useValue:{want(){}}},{provide:UtxoEvidenceService,useValue:api}]});const page=TestBed.createComponent(UtxoIntelligenceComponent);page.detectChanges();return page;};
  const text=(page:any)=>page.nativeElement.textContent.replace(/\s+/g,' ');
  let page=open();expect(text(page).match(/Counted at block 887,412\./g)).toHaveLength(3);expect(text(page)).not.toContain('Not available');
  tip.next(887415);page.detectChanges();expect(text(page)).toContain('Counted at block 887,412, 3 blocks ago.');
  tip.next(887412+145);page.detectChanges();expect(text(page)).toContain('The coin count is not available right now.');expect(text(page)).not.toMatch(/Counted at|Under a day|Too small/);expect(page.nativeElement.querySelectorAll('.bars,.flow,.tiles')).toHaveLength(0);page.destroy();
  tip.next(887412);gone='cohorts';page=open();expect(text(page)).toContain('How long coins have rested'+'Not available right now.');expect(text(page)).not.toContain('Under a day');expect(text(page)).toContain('Too small to spend');page.destroy();
 });
 it('lists coin sizes smallest first, in bitcoin, with the block they were counted at',()=>{
  const tip=new BehaviorSubject(887412),value={blockHeight:887412,valueCohorts:[{label:'>=1B sats',supplyPercentage:'60'},{label:'<10k sats',supplyPercentage:'40'}],scriptTypes:[]};
  const api={watch$:(path:string)=>of(path.endsWith('distribution')?{kind:'available',value,message:null}:{kind:'unavailable',value:null,message:'x'})};
  TestBed.configureTestingModule({providers:[provideRouter([]),{provide:StateService,useValue:{network:'',env:{ROOT_NETWORK:'signet'},chainTip$:tip}},{provide:SeoService,useValue:{setTitle(){}}},{provide:UtxoEvidenceService,useValue:api}]});
  TestBed.overrideComponent(UtxoSetComponent,{set:{template:readFileSync('src/app/universe/utxo-set/utxo-set.component.html','utf8'),styles:[],styleUrls:[]}});
  const page=TestBed.createComponent(UtxoSetComponent);page.detectChanges();
  expect([...page.nativeElement.querySelectorAll('.bars span')].map((x:any)=>x.textContent)).toEqual(['Under 0.0001 BTC','10 BTC and more']);expect(page.nativeElement.textContent).toContain('at block 887,412');
  tip.next(887412+145);page.detectChanges();expect(page.nativeElement.querySelectorAll('.bars')).toHaveLength(0);expect(page.nativeElement.textContent).not.toContain('887,412');page.destroy();
 });
});
