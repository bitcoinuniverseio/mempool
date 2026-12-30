import { Inject,Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { Observable,merge,identity,interval,of,defer } from 'rxjs';
import { startWith,switchMap,map,catchError,timeout } from 'rxjs/operators';
import { checkedUtxoEvidence } from './utxo-evidence';
export interface UtxoEvidence<T=any>{kind:'loading'|'available'|'unavailable';value:T|null;message:string|null;}
@Injectable({providedIn:'root'})
export class UtxoEvidenceService {
 constructor(@Inject(HttpClient) private http:HttpClient,@Inject(StateService) private state:StateService){}
 private get base(){const network=this.state.network??'';const prefix=network&&network!==(this.state.env.ROOT_NETWORK??'mainnet')?'/'+network:'';return (this.state.isBrowser?'':`${this.state.env.NGINX_PROTOCOL}://${this.state.env.NGINX_HOSTNAME}:${this.state.env.NGINX_PORT}`)+prefix;}
 watch$<T=any>(path:string):Observable<UtxoEvidence<T>>{
  // A refresh keeps the last count on screen until its answer is there. Only a first read or another network starts empty.
  const fresh=this.state.networkChanged$.pipe(map(()=>true),startWith(true));
  const reads=this.state.isBrowser?merge(fresh,interval(30000).pipe(map(()=>false))):fresh;
  return reads.pipe(switchMap(empty=>defer(()=>{
   const network=this.state.network||this.state.env.ROOT_NETWORK||'mainnet';
   return this.http.get<unknown>(this.base+path,{headers:{'Cache-Control':'no-store'}}).pipe(timeout({first:15000}),map(value=>{
    if(network!==(this.state.network||this.state.env.ROOT_NETWORK||'mainnet'))throw Error('UTXO context changed.');
    const result=checkedUtxoEvidence(path,value,network);
    return {kind:'available' as const,value:result.value as T,message:result.disclosure};
   }));
  }).pipe(catchError(()=>of({kind:'unavailable' as const,value:null,message:$localize`:@@mempool.common.off:Not available right now.`})),empty?startWith({kind:'loading' as const,value:null,message:null}):identity)));
 }
}
