// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { afterEach,beforeAll,describe,expect,it,vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule,platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { of,Subject,throwError } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '../universe-api.service';
import { ChangeDetectorRef } from '@angular/core';
import { DecentralizedMiningApiService } from '../mining-decentralized/decentralized-mining.service';
import { MiningWayComponent } from '../mining-decentralized/mining-look';
import { StratumV2Component } from './stratum-v2.component';
import { configuredFixture,pagesFixture } from './stratum-v2.fixtures';
describe('Actual SV2 template truthful facts',()=>{
 beforeAll(()=>{Object.defineProperty(StratumV2Component,'ctorParameters',{configurable:true,value:()=>[{type:UniverseApiService},{type:SeoService},{type:StateService}]});Object.defineProperty(MiningWayComponent,'ctorParameters',{configurable:true,value:()=>[{type:DecentralizedMiningApiService},{type:ChangeDetectorRef}]});TestBed.initTestEnvironment(BrowserDynamicTestingModule,platformBrowserDynamicTesting());});afterEach(()=>TestBed.resetTestingModule());
 function render(failed=false,profile:any=configuredFixture){const changed=new Subject<string>();const state={network:'signet',networkChanged$:changed,env:{ROOT_NETWORK:'mainnet',BASE_MODULE:'mempool',SV2_SOURCE_PROFILE:profile}};TestBed.overrideComponent(StratumV2Component,{set:{template:readFileSync('src/app/universe/stratum-v2/stratum-v2.component.html','utf8'),templateUrl:undefined,styles:[],styleUrls:[]}});TestBed.configureTestingModule({providers:[provideRouter([]),{provide:DecentralizedMiningApiService,useValue:{getShares$:()=>of([])}},{provide:StateService,useValue:state},{provide:SeoService,useValue:{setTitle:vi.fn()}},{provide:UniverseApiService,useValue:{getStratumV2Page$:(f:keyof typeof pagesFixture)=>failed&&f==='declarations'?throwError(()=>new Error('Native declaration unavailable')):of(pagesFixture[f])}}]});const fixture=TestBed.createComponent(StratumV2Component);fixture.detectChanges();return{fixture,state,changed,element:fixture.nativeElement as HTMLElement};}
 it('displays independently labelled regtest/retention and remaining coinbase without unsupported Noise or total claims',()=>{const r=render();const text=r.element.textContent;expect(text).toContain(', regtest');expect(text).toContain('Reward left');expect(text).toMatch(/[\d,]+ sats/);expect(text).not.toMatch(/total|Unknown/i);expect(text).not.toContain('Noise Secured');expect(text).not.toContain('null');expect(r.element.querySelectorAll('[role=region][tabindex="0"]')).toHaveLength(3);});
 it('never presents a connection that is only set up as one seen in use',()=>{const c=render().fixture.componentInstance;expect(c.way({protocol:'SV2',security:'noise',evidence:'configured'})).toBe('SV2, noise, not seen in use');expect(c.way({protocol:'SV2',security:'plaintext',evidence:'observed-traffic'})).toBe('SV2, plaintext');expect(c.way({protocol:'unknown',security:'unknown',evidence:'unknown'})).toBe('');});
 it('declaration failure keeps observed roles/template visible, and context with no profile clears all retained source tables',()=>{const r=render(true);expect(r.element.textContent).toContain('template-provider');expect(r.element.textContent).toContain('Not available right now. Try again.');expect(r.element.textContent).toContain('Reward left');r.state.env.SV2_SOURCE_PROFILE=null;r.changed.next('testnet');r.fixture.detectChanges();expect(r.element.textContent).not.toContain('Reward left');expect(r.element.textContent).not.toContain('template-provider');expect(r.element.querySelector('details,table')).toBeNull();expect(r.element.querySelectorAll('tbody tr')).toHaveLength(0);});
 it('without test data shows who picks the payments and where to start, and no outage',()=>{const {element}=render(false,null);
  expect(element.querySelector('app-mining-picture svg')?.getAttribute('aria-label')).toContain('Each miner fills their own block');
  expect(element.textContent).toContain('Yes, at DMND');expect(element.querySelector('a.btn-primary')?.getAttribute('href')).toBe('https://stratumprotocol.org/');
  expect(element.textContent).not.toMatch(/Unknown|Not available|Test network data/);});
});
