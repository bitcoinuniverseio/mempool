import {describe,it,expect,vi,afterEach} from 'vitest';
import {Injector,runInInjectionContext,DestroyRef} from '@angular/core';
import {Router} from '@angular/router';
import {Subject,of,throwError} from 'rxjs';
import {StateService} from '@app/services/state.service';
import {UniverseApiService} from '@app/universe/universe-api.service';
import {CommandPaletteComponent} from './command-palette.component';
import {saveQuery,pushRecent,loadSaved,loadRecent} from './command-history';
function setup(){const ended:Function[]=[],events=new Subject(),networkChanged$=new Subject(),search$=vi.fn(()=>of<any>({groups:[]}));const injector=Injector.create({providers:[{provide:Router,useValue:{url:'/',events}},{provide:StateService,useValue:{network:'mainnet',networkChanged$}},{provide:UniverseApiService,useValue:{search$}},{provide:DestroyRef,useValue:{onDestroy:(cb:Function)=>{ended.push(cb);return ()=>{};}}}]});return {c:runInInjectionContext(injector,()=>new CommandPaletteComponent()),search$,end:()=>{ended.forEach(cb=>cb());injector.destroy();}};}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('command request and secret boundaries',()=>{
 it('refuses known key-shaped history in disposable storage',()=>{const values=new Map<string,string>();const storage={getItem:(k:string)=>values.get(k)||null,setItem:(k:string,v:string)=>values.set(k,v)} as any;const input='xprv'+'A'.repeat(30);expect(saveQuery(storage,input)).toBe(false);pushRecent(storage,input);expect(values.size).toBe(0);expect(loadSaved(storage)).toEqual([]);expect(loadRecent(storage)).toEqual([]);});
 it('sends nothing of a phrase or key while it is being typed or pasted',()=>{
  vi.useFakeTimers();
  const {c,search$,end}=setup();
  const phrase='abandon ability able about above absent absorb abstract absurd abuse access accident'.split(' ');
  for(let n=4;n<=phrase.length;n++){c.onValueChange(phrase.slice(0,n).join(' '));vi.advanceTimersByTime(400);}
  for(const key of ['xprv9s21','6PRVWUbkzz','secret-extended-key-main1q','L'+'a'.repeat(40)]){c.onValueChange(key);vi.advanceTimersByTime(400);}
  expect(search$).not.toHaveBeenCalled();
  c.onValueChange('uncommon goods');vi.advanceTimersByTime(400);
  expect(search$).toHaveBeenCalledOnce();
  end();
 });
 it('does not remember the start of a phrase',()=>{
  const values=new Map<string,string>();
  const storage={getItem:(k:string)=>values.get(k)||null,setItem:(k:string,v:string)=>values.set(k,v)} as any;
  const input='abandon ability able about above';
  expect(saveQuery(storage,input)).toBe(false);
  pushRecent(storage,input);
  expect(values.size).toBe(0);
 });
 it('invalidates remote results immediately and reruns unchanged text when allChains changes',()=>{vi.useFakeTimers();const {c,search$,end}=setup();c.onValueChange('alpha');vi.advanceTimersByTime(250);expect(search$).toHaveBeenCalledTimes(1);c.toggleAllChains();vi.advanceTimersByTime(250);expect(search$).toHaveBeenCalledTimes(2);expect(search$).toHaveBeenLastCalledWith('alpha','bitcoin',false);(c as any).remoteCandidates.set([{label:'old'}]);c.onValueChange('beta');expect((c as any).remoteCandidates()).toEqual([]);end();});
 it('drops late clipboard completion after edit or destroy',async()=>{let resolve!:(v:string)=>void;vi.stubGlobal('navigator',{clipboard:{readText:()=>new Promise<string>(r=>resolve=r)}});const {c,end}=setup();const pending=c.pasteFromClipboard();c.onValueChange('newer');resolve('older');await pending;expect(c.value()).toBe('newer');const second=c.pasteFromClipboard();end();resolve('old');await second;expect(c.value()).toBe('newer');});
 it('drops late QR result and closes its bitmap',async()=>{let resolve!:(v:any)=>void;const close=vi.fn();vi.stubGlobal('window',{BarcodeDetector:class {detect(){return new Promise(r=>resolve=r);}}});vi.stubGlobal('createImageBitmap',async()=>({close}));const {c,end}=setup();const pending=c.onQrImage({target:{files:[{}],value:'x'}} as any);await Promise.resolve();c.onValueChange('newer');resolve([{rawValue:'older'}]);await pending;expect(c.value()).toBe('newer');expect(close).toHaveBeenCalledOnce();end();});
 it('puts the cursor in the field once the panel is drawn',async()=>{vi.useFakeTimers();const {c,end}=setup();const focus=vi.fn();c.show();await Promise.resolve();c.queryInput={nativeElement:{focus}} as any;vi.runAllTimers();expect(focus).toHaveBeenCalledOnce();end();});
 it('keeps a saved search after it is used',()=>{const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});const {c,end}=setup();c.onValueChange('840000');expect(c.isSaved()).toBe(false);c.toggleSaved();expect(c.isSaved()).toBe(true);c.onValueChange('');const saved=c.groups().find(g=>g.title==='Saved')!.candidates[0];c.choose(saved);expect(c.value()).toBe('840000');expect(c.saved()).toHaveLength(1);c.toggleSaved();expect(c.saved()).toEqual([]);end();});
 it('says nothing was found only after an answer, and says when the search failed',()=>{vi.useFakeTimers();const {c,search$,end}=setup();c.onValueChange('qqq');expect(c.remoteState()).toBe('searching');vi.advanceTimersByTime(250);expect(c.remoteState()).toBe('answered');search$.mockReturnValueOnce(throwError(()=>new Error('down')));c.onValueChange('www');expect(c.remoteState()).toBe('searching');vi.advanceTimersByTime(250);expect(c.remoteState()).toBe('failed');c.retry();vi.advanceTimersByTime(250);expect(c.remoteState()).toBe('answered');end();});
 it.each([
  ['an older answer with an empty Bitcoin list',{groups:[{chain:'bitcoin',network:'mainnet',results:[]}],failures:[]},true],
  ['an answer that names what was skipped',{groups:[{chain:'bitcoin',network:'mainnet',results:[]}],failures:[],notSearched:[{chain:'bitcoin'}]},true],
  ['an answer that skipped nothing',{groups:[{chain:'bitcoin',network:'mainnet',results:[]}],failures:[],notSearched:[]},false],
  ['a Bitcoin failure',{groups:[{chain:'bitcoin',network:'mainnet',results:[]}],failures:[{chain:'bitcoin',code:'unavailable'}]},false],
  ['another chain only',{groups:[{chain:'zcash',network:'mainnet',results:[]}],failures:[]},false],
 ])('knows whether Bitcoin was searched: %s',(_name,answer,skipped)=>{vi.useFakeTimers();const {c,search$,end}=setup();search$.mockReturnValue(of(answer as any));c.onValueChange('DOG');vi.advanceTimersByTime(250);expect(c.bitcoinNotSearched()).toBe(skipped);c.onValueChange('');expect(c.bitcoinNotSearched()).toBe(false);end();});
 it.each([
  ['no such rune',[{chain:'bitcoin',protocol:'runes',found:false,heightAtomic:'981341'}],{what:'rune',height:'981,341'}],
  ['no such inscription',[{chain:'bitcoin',protocol:'ordinals',found:false,heightAtomic:'981341'}],{what:'inscription',height:'981,341'}],
  ['a rune was found',[{chain:'bitcoin',protocol:'runes',found:true,heightAtomic:'981341'}],null],
  ['another chain',[{chain:'zcash',protocol:'runes',found:false,heightAtomic:'981341'}],null],
  ['a height that is not a number',[{chain:'bitcoin',protocol:'runes',found:false,heightAtomic:'soon'}],null],
  ['an older answer without the field',undefined,null],
 ])('says up to which block Bitcoin was read: %s',(_name,searchedThrough,miss)=>{vi.useFakeTimers();const {c,search$,end}=setup();search$.mockReturnValue(of({groups:[],failures:[],searchedThrough} as any));c.onValueChange('NOSUCH');vi.advanceTimersByTime(250);expect(c.bitcoinMiss()).toEqual(miss);c.onValueChange('');expect(c.bitcoinMiss()).toBeNull();end();});
 it.each(['unavailable','deadline'])('a Bitcoin index that did not answer (%s) is a failed search, not an unsearched one',(code)=>{vi.useFakeTimers();const {c,search$,end}=setup();search$.mockReturnValue(of({groups:[{chain:'bitcoin',network:'mainnet',results:[]}],failures:[{chain:'bitcoin',code}],notSearched:[{chain:'bitcoin',network:'mainnet',what:'asset-references',protocols:['runes','brc20']}],searchedThrough:[]} as any));c.onValueChange('some rune');vi.advanceTimersByTime(250);expect(c.remoteState()).toBe('failed');expect(c.bitcoinNotSearched()).toBe(false);end();});
 it.each(['f'.repeat(64),'99999999','1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'])('never talks about token names for %s',(text)=>{vi.useFakeTimers();const {c,end}=setup();c.onValueChange(text);vi.advanceTimersByTime(250);expect(c.localResults().length).toBeGreaterThan(0);end();});
});
