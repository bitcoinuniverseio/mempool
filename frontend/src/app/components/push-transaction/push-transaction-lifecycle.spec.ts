// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetMemory } from '@app/shared/components/send-outcome/unclear-sends';
import { UntypedFormBuilder } from '@angular/forms';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { PushTransactionComponent } from './push-transaction.component';
import { ApiService } from '@app/services/api.service';
/** Bitcoin's first payment, public since 2009. */
const FIRST_PAYMENT='0100000001c997a5e56e104102fa209c6a852dd90660a20b2d9c352423edce25857fcd3704000000004847304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901ffffffff0200ca9a3b00000000434104ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84cac00286bee0000000043410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac00000000';
function setup() {
 const network=new BehaviorSubject('signet');const api={postTransaction$:vi.fn(),submitPackage$:vi.fn().mockReturnValue(of({'package_msg':'success','tx-results':{}}))};
 const c=new PushTransactionComponent(new UntypedFormBuilder(),api as any,{network:'signet',networkChanged$:network} as any,{setTitle:vi.fn(),setDescription:vi.fn()} as any,{} as any,{fragment:of(null)} as any,{navigate:vi.fn()} as any,{transform:(x:string)=>x} as any);c.ngOnInit();return {c,api,network};
}
beforeEach(()=>{sessionStorage.clear();forgetMemory();});
describe('push form lifecycle and exact amount boundary',()=>{
 it('never sends a payment again without a clear answer, not even after a reload',async()=>{
  const {c,api}=setup();api.postTransaction$.mockReturnValue(throwError(()=>({status:504})));c.pushTxForm.get('txHash').setValue(FIRST_PAYMENT);
  expect(c.locked).toBe(false);await expect(c.postTx()).resolves.toBeNull();expect(c.outcome?.kind).toBe('unknown');expect(c.pushTxForm.get('txHash').value).toBe(FIRST_PAYMENT);expect(c.locked).toBe(true);
  await expect(c.postTx()).resolves.toBeNull();expect(api.postTransaction$).toHaveBeenCalledOnce();
  forgetMemory();const again=setup();await expect(again.c.postTx(FIRST_PAYMENT.toUpperCase())).resolves.toBeNull();expect(again.api.postTransaction$).not.toHaveBeenCalled();
  expect(again.c.outcome).toMatchObject({kind:'unknown',txids:['f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16']});
  again.c.pushTxForm.get('txHash').setValue('bb');expect(again.c.locked).toBe(false);
 });
 it('counts a page closed while sending as unclear, and a clear answer as settled',async()=>{
  const {c,api}=setup();api.postTransaction$.mockReturnValue(new Subject());void c.postTx('aa');c.ngOnDestroy();forgetMemory();
  const next=setup();await next.c.postTx('aa');expect(next.api.postTransaction$).not.toHaveBeenCalled();expect(next.c.outcome?.kind).toBe('unknown');
  next.api.postTransaction$.mockReturnValueOnce(throwError(()=>({status:429}))).mockReturnValueOnce(of('txid'));await next.c.postTx('bb');expect(next.c.outcome?.kind).toBe('not-sent');await expect(next.c.postTx('bb')).resolves.toBe('txid');
 });
 it('does not repeat an unclear package, but takes one with a new payment in it',async()=>{
  const {c,api}=setup();api.submitPackage$.mockReturnValue(throwError(()=>({status:503})));c.submitTxsForm.patchValue({txs:'aa,bb'});c.submitTxs();await vi.waitFor(()=>expect(c.packageOutcome?.kind).toBe('unknown'));expect(c.packageLocked).toBe(true);
  c.submitTxs();expect(api.submitPackage$).toHaveBeenCalledOnce();c.submitTxsForm.patchValue({txs:'aa,cc'});expect(c.packageLocked).toBe(false);c.submitTxs();expect(api.submitPackage$).toHaveBeenCalledTimes(2);
 });
 it('guards duplicate broadcasts and cancels on network change and destroy',async()=>{const {c,api,network}=setup();const old=new Subject<string>();api.postTransaction$.mockReturnValue(old);const pending=c.postTx('aa');await expect(c.postTx('aa')).resolves.toBeNull();expect(api.postTransaction$).toHaveBeenCalledOnce();network.next('testnet');expect(old.observed).toBe(false);await expect(pending).resolves.toBeNull();expect(c.txId).toBe('');const fresh=c.postTx('bb');c.ngOnDestroy();await expect(fresh).resolves.toBeNull();await expect(c.postTx('cc')).resolves.toBeNull();expect(api.postTransaction$).toHaveBeenCalledTimes(2);});
 it('refuses fractional burn, excessive precision and nonfinite amounts without dispatch',()=>{for(const [field,value]of[['maxburnamount','1.5'],['maxburnamount','9007199254740993'],['maxfeerate','0.0001'],['maxfeerate','Infinity'],['maxfeerate','1e3']]){const {c,api}=setup();c.submitTxsForm.patchValue({txs:'aa,bb',[field]:value});c.submitTxs();expect(api.submitPackage$).not.toHaveBeenCalled();expect(c.errorPackage).toBeTruthy();}});
 it('converts exact atomic units, preserves zero, guards pending package and cancels destroy',()=>{const {c,api}=setup();const request=new Subject();api.submitPackage$.mockReturnValue(request);c.submitTxsForm.patchValue({txs:'aa,bb',maxfeerate:'1.001',maxburnamount:'1'});c.submitTxs();expect(api.submitPackage$).toHaveBeenCalledWith(['aa','bb'],0.00001001,0.00000001);c.submitTxs();expect(api.submitPackage$).toHaveBeenCalledOnce();c.ngOnDestroy();expect(request.observed).toBe(false);const other=setup();other.c.submitTxsForm.patchValue({txs:'cc,dd',maxfeerate:'0',maxburnamount:'0'});other.c.submitTxs();expect(other.api.submitPackage$).toHaveBeenCalledWith(['cc','dd'],0,0);});
 it('keeps explicit zero constraints on a single-item package',()=>{const {c,api}=setup();c.submitTxsForm.patchValue({txs:'aa',maxfeerate:0,maxburnamount:0});c.submitTxs();expect(api.postTransaction$).not.toHaveBeenCalled();expect(api.submitPackage$).toHaveBeenCalledWith(['aa'],0,0);});
 it('cancels a pending package at network change and retains failed input for retry',async()=>{const {c,api,network}=setup();const old=new Subject();api.submitPackage$.mockReturnValueOnce(old).mockReturnValueOnce(throwError(()=>({message:'package unavailable'})));c.submitTxsForm.patchValue({txs:'aa,bb'});c.submitTxs();network.next('testnet');expect(old.observed).toBe(false);expect(c.isLoadingPackage).toBe(false);c.submitTxs();await vi.waitFor(()=>expect(c.packageOutcome?.kind).toBe('unknown'));expect(c.isLoadingPackage).toBe(false);expect(c.submitTxsForm.get('txs').value).toBe('aa,bb');});
 it('serializes zero and one sat without exponent notation',()=>{const api=Object.create(ApiService.prototype);api.apiBaseUrl='';api.apiBasePath='/signet';api.httpClient={post:vi.fn().mockReturnValue(of({}))};api.submitPackage$(['aa'],0,0.00000001);expect(api.httpClient.post).toHaveBeenCalledWith('/signet/api/v1/txs/package?maxfeerate=0.00000000&maxburnamount=0.00000001',['aa']);});
 it('names the payment to look up when the answer was lost',async()=>{const {c,api}=setup();api.postTransaction$.mockReturnValue(throwError(()=>({status:504})));await c.postTx(FIRST_PAYMENT);expect(c.outcome).toMatchObject({kind:'unknown',txids:['f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16']});expect(c.error).toBe('');});
 it('clears the old answer before sending again',async()=>{const {c,api}=setup();api.postTransaction$.mockReturnValueOnce(throwError(()=>({status:400,error:'{"error":"sendrawtransaction RPC error: {\\"code\\":-26}"}'}))).mockReturnValueOnce(of('txid'));await c.postTx('aa');expect(c.outcome?.kind).toBe('refused');await c.postTx('aa');expect(c.outcome).toBeNull();expect(c.txId).toBe('txid');});
});
