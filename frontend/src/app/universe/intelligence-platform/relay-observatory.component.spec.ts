import { ChangeDetectorRef,provideZonelessChangeDetection } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { renderApplication } from '@angular/platform-server';
import { Subject,of } from 'rxjs';
import { describe,it,expect,vi } from 'vitest';
import { StateService } from '@app/services/state.service';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { peerDots, RelayObservatoryComponent, sightingOf } from './relay-observatory.component';
function setup(){const network=new Subject<string>();const pending=new Subject<any>();const state:any={isBrowser:false,network:'signet',env:{NGINX_PROTOCOL:'http',NGINX_HOSTNAME:'localhost',NGINX_PORT:8999,ROOT_NETWORK:'mainnet'},networkChanged$:network};const http={get:vi.fn((url:string)=>url.includes('/transactions/')?pending:of({recent_propagation_sample:[]}))};const c=new RelayObservatoryComponent(http as any,state,{markForCheck:vi.fn()} as unknown as ChangeDetectorRef);c.ngOnInit();return{c,http,state,network,pending};}
describe('relay UI evidence ownership',()=>{
 it('uses selected network, recent observed samples only, and clears stale searches',()=>{const {c,http,pending,network,state}=setup();c.loadSampleTx();expect(c.searchTxid).toBe('');c.editTxid('ab'.repeat(32));c.searchTx();expect(http.get.mock.calls.at(-1)![0]).toContain('/signet/api/v1/intelligence/relay/transactions/');c.editTxid('bc'.repeat(32));pending.next({txid:'old'});expect(c.activeLifecycle).toBeNull();c.searchTx();state.network='mainnet';network.next('mainnet');pending.next({txid:'old-network'});expect(c.activeLifecycle).toBeNull();expect(http.get.mock.calls.at(-1)![0]).not.toContain('/signet/');c.ngOnDestroy();});
 it('renders departures as unknown causes and does not invent latency or acceptance',async()=>{const html=await renderApplication(async context=>{const app=await bootstrapApplication(RelayObservatoryComponent,{providers:[provideZonelessChangeDetection(),provideRouter([]),{provide:HttpClient,useValue:{get:()=>of(null)}},{provide:StateService,useValue:{isBrowser:false,network:'mainnet',env:{NGINX_PROTOCOL:'http',NGINX_HOSTNAME:'localhost',NGINX_PORT:80,ROOT_NETWORK:'mainnet'},networkChanged$:new Subject<string>()}}]},context);const c=app.components[0].instance as RelayObservatoryComponent;c.overview=null;c.activeLifecycle={scope:'Local poll detections only',first_observed_utc:'2026-09-15T00:00:00Z',retention:{events_pruned:0},events:[{source_sequence:2,observed_at_utc:'2026-09-15T00:00:01Z',payload:{txid:'ab'.repeat(32),presence:'left_mempool',previous_complete_poll_utc:null,complete_poll:true}}]};app.components[0].changeDetectorRef.detectChanges();return app;},{document:'<html><body><app-relay-observatory></app-relay-observatory></body></html>',url:'http://localhost/',allowedHosts:['localhost']});expect(html).toContain('Left our mempool');expect(html).toContain('Unknown');expect(html).not.toContain('Trans-continental');expect(html).not.toContain('>Accepted<');});
 it('never calls a failed check a transaction that was not seen',()=>{
  const said=(answer:any)=>{const {c,http}=setup();http.get.mockImplementation((()=>answer) as any);c.editTxid('ab'.repeat(32));c.searchTx();return [c.searchError,!!c.activeLifecycle];};
  const event={observed_at_utc:'2026-09-15T00:00:01Z',payload:{txid:'ab'.repeat(32),presence:'present'}};
  expect(said(throwError(()=>({status:404,error:{stage:'transaction-not-observed'}})))).toEqual(['unseen',false]);
  for(const bad of [{status:404,error:{message:'Cannot GET'}},{status:503},{status:429}])expect(said(throwError(()=>bad))).toEqual(['unavailable',false]);
  expect(said(of({txid:'cd'.repeat(32),events:[event]}))).toEqual(['unavailable',false]);expect(said(of({txid:'ab'.repeat(32),events:[]}))).toEqual(['unavailable',false]);
  expect(said(of({txid:'ab'.repeat(32),events:[event]}))).toEqual([null,true]);
  const {c}=setup();c.editTxid('abc');c.searchTx();expect(c.searchError).toBe('mistyped');
 });
 it('keeps the paused list still, admits gaps, and draws one dot for each connection',()=>{
  const {c}=setup(),seen=(n:number)=>({txid:String(n).repeat(64),present:true,at:'2026-09-15T00:00:01Z'});
  c.sightings=[seen(1)];c.pause();c.sightings=[seen(2),seen(1)];expect(c.shown).toHaveLength(1);c.pause();expect(c.shown).toHaveLength(2);
  c.overview={collection:{status:'observing',dropped_events:0}};expect(c.gaps).toBe(false);c.overview={collection:{status:'interrupted',dropped_events:0}};expect(c.gaps).toBe(true);
  const dots=peerDots({bip324_peers:26,legacy_peers:12,unknown_transport_peers:4});expect(dots).toHaveLength(42);expect(new Set(dots.map(d=>d.x+','+d.y)).size).toBe(42);expect(peerDots(null)).toEqual([]);
  const hidden={peer_list:{state:'not-shared'},total_peers:12,bip324_peers:null,legacy_peers:null,unknown_transport_peers:null};expect(peerDots(hidden).map(d=>d.kind)).toEqual(Array(12).fill('unknown'));expect(peerDots({...hidden,total_peers:null})).toEqual([]);
  c.overview={transport:hidden};expect(c.countOnly).toBe(true);c.overview={transport:{bip324_peers:0,legacy_peers:3,unknown_transport_peers:0}};expect(c.countOnly).toBe(false);
  expect(sightingOf({payload:{txid:'ab'.repeat(32),presence:'accepted'},observed_at_utc:'2026-09-15T00:00:01Z'})).toBeNull();expect(sightingOf(null)).toBeNull();
 });
 it('says it is delayed when an open connection stays silent, until something comes in',()=>{
  vi.useFakeTimers();let source:any;
  vi.stubGlobal('EventSource',class{handlers:any={};onopen:any;onerror:any;constructor(){source=this;}addEventListener(name:string,run:any){this.handlers[name]=run;}close(){}});
  try{
   const {c,state}=setup();state.isBrowser=true;state.network='mainnet';c.refreshAll();source.onopen();expect(c.streamWord).toBe('Live');
   vi.advanceTimersByTime(60_000);expect(c.streamWord).toBe('Delayed');
   const send=(network:string)=>source.handlers['intelligence.relay.transaction']({data:JSON.stringify({network,observed_at_utc:'2026-12-24T00:00:00Z',payload:{txid:'ab'.repeat(32),presence:'present'}})});
   send('signet');expect(c.sightings).toHaveLength(0);expect(c.streamWord).toBe('Delayed');send('mainnet');expect(c.sightings).toHaveLength(1);expect(c.streamWord).toBe('Live');
   source.onerror();expect(c.streamWord).toBe('Reconnecting');expect(c.gaps).toBe(true);vi.advanceTimersByTime(60_000);expect(c.streamWord).toBe('Reconnecting');c.ngOnDestroy();
  }finally{vi.unstubAllGlobals();vi.useRealTimers();}
 });
});
