// @vitest-environment jsdom
import 'zone.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { UtxoReconstructionComponent } from './utxo-reconstruction.component';
import { readFileSync } from 'node:fs';
import type { UtxoReconstructionV4View } from './utxo-reconstruction-v4-view';

describe('actual reconstruction template version and source disclosure', () => {
  beforeAll(() => {
    Object.defineProperty(UtxoReconstructionComponent, 'ctorParameters', { configurable:true, value:() => [{type:HttpClient},{type:StateService},{type:ChangeDetectorRef}] });
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
  });
  afterEach(() => TestBed.resetTestingModule());
  it('renders independent V4 fallback limits and shared tip with no replacement glyph or eligible output claim', () => {
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:HttpClient,useValue:{delete:vi.fn().mockReturnValue(of({}))}},
      {provide:StateService,useValue:{network:'signet',networkChanged$:new BehaviorSubject('signet'),env:{ROOT_NETWORK:'mainnet'}}}]});
    const fixture=TestBed.createComponent(UtxoReconstructionComponent);fixture.detectChanges();
    const native=JSON.parse(readFileSync('src/app/components/address/utxo-reconstruction-v4-native-fallback.fixture.json','utf8')) as {views:UtxoReconstructionV4View[]};
    const c=fixture.componentInstance;c.version='v4';c.view=native.views.find(view=>view.globalMempoolProof.mode==='strict-global-fallback');
    c['cd'].markForCheck();fixture.detectChanges();const text=fixture.nativeElement.textContent;
    const facts=[...fixture.nativeElement.querySelectorAll('.recon-facts dd')].map((fact:HTMLElement)=>fact.textContent);
    expect(facts[0]).toBe('In progress');expect(facts[1]).toBe('325,621');expect(facts[2]).toBe(c.v4View.latestObservedTip.blockHash);
    expect(fixture.nativeElement.querySelector('.recon-raw')).toBeNull();
    c.rawOpen=true;c['cd'].markForCheck();fixture.detectChanges();
    const raw=JSON.parse(fixture.nativeElement.querySelector('.recon-raw').textContent);
    expect(raw.globalMempoolProof).toEqual(c.v4View.globalMempoolProof);expect(raw.progress).toEqual(c.v4View.progress);
    expect(raw.globalMempoolProof).toMatchObject({mode:'strict-global-fallback',fallbackReason:'GLOBAL_POOL_EXCEEDS_PROOF_CAPACITY',transactionCount:2429,maximumTransactions:100,retainedBytes:512,maximumRetainedBytes:524288});
    expect(text).toContain('Not complete yet.');expect(fixture.nativeElement.querySelector('.recon-list')).toBeNull();expect(fixture.nativeElement.querySelector('.recon-held')).toBeNull();
    expect(text).not.toContain('\uFFFD');expect(text).not.toContain('{{');expect(text).toContain('coin list straight from the chain');expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelector('option[value=v4]')).not.toBeNull();
  });
  it('distinguishes actual irrelevant-proof retention from global observation and byte accounting',()=>{
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:HttpClient,useValue:{delete:vi.fn().mockReturnValue(of({}))}},
      {provide:StateService,useValue:{network:'signet',networkChanged$:new BehaviorSubject('signet'),env:{ROOT_NETWORK:'mainnet'}}}]});
    const fixture=TestBed.createComponent(UtxoReconstructionComponent);fixture.detectChanges();
    const native=JSON.parse(readFileSync('src/app/components/address/utxo-reconstruction-v4-native-measurement.fixture.json','utf8')) as {value:UtxoReconstructionV4View};
    const c=fixture.componentInstance;c.version='v4';c.view=native.value;c['cd'].markForCheck();fixture.detectChanges();
    c.rawOpen=true;c['cd'].markForCheck();fixture.detectChanges();
    const raw=JSON.parse(fixture.nativeElement.querySelector('.recon-raw').textContent);
    expect(raw.globalMempoolProof).toEqual(native.value.globalMempoolProof);expect(raw.globalMempoolProof.mode).toBe('irrelevant-delta-proof');expect(raw.globalMempoolProof.maximumRetainedBytes).toBe(524288);
    expect(raw.result?.items).toBeUndefined();
  });

  it('starts with one button, and shows waiting payments beside the balance, never inside it', () => {
    const answers=(JSON.parse(readFileSync('src/app/components/address/utxo-reconstruction-v5.fixture.json','utf8')) as object[]);
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:HttpClient,useValue:{post:vi.fn(()=>of(answers.shift())),delete:vi.fn().mockReturnValue(of({}))}},
      {provide:StateService,useValue:{network:'',networkChanged$:new BehaviorSubject(''),env:{ROOT_NETWORK:'mainnet'}}}]});
    const fixture=TestBed.createComponent(UtxoReconstructionComponent);fixture.componentRef.setInput('address','address');fixture.detectChanges();
    const element=fixture.nativeElement as HTMLElement,labels=():string[]=>[...element.querySelectorAll('button')].map(button=>button.textContent.trim());
    const press=(label:string):void=>{[...element.querySelectorAll('button')].find(button=>button.textContent.trim()===label).click();fixture.detectChanges();};
    expect(labels()).toEqual(['List every coin']);expect(element.querySelector('select').closest('details').open).toBe(false);
    press('List every coin');
    for(let i=0;i<4;i++){expect(labels()).toEqual(['Pause','Stop']);expect(element.textContent).toContain('Not complete yet.');expect(element.querySelector('.recon-list')).toBeNull();press('Pause');press('Continue');}
    expect(labels()).toEqual(['Count again','Check waiting payments']);
    expect(element.querySelector('.recon-held').textContent).toContain('0.00000110');
    expect([...element.querySelectorAll('.recon-tile')].map(tile=>tile.firstElementChild.textContent)).toEqual(['Held','On its way out','On its way in']);
    expect(element.querySelectorAll('.recon-list li')).toHaveLength(2);
  });
});
