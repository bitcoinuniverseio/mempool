import { ChangeDetectionStrategy,Component,Inject,OnInit,OnDestroy,Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BehaviorSubject,Observable,combineLatest,Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { CoinsMadeComponent } from './coins-made';
import { UtxoEvidenceService } from './utxo-evidence.service';
import { atomicToDisplay } from '../portfolio/shared/exact';
interface UtxoViewModel {kind:'loading'|'ready'|'error';checkpoints?:any[];valueCohorts?:any[];scriptTypes?:any[];protocolUtxos?:any;utreexo?:any;message?:string;unavailable?:string[];disclosures?:string[];}
const KINDS: Record<string, string> = { p2tr: 'Taproot, bc1p…', p2wpkh: 'SegWit, bc1q…', p2wsh: 'SegWit script, bc1q…', p2sh: 'Script, 3…', p2pkh: 'Oldest, 1…', p2pk: 'Bare key, no address' };
@Component({
  selector: 'app-utxo-set',
  templateUrl: './utxo-set.component.html',
  styles: [`
    .supply { padding-block: 2rem 4rem; }
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); font-weight: 700; margin: 0 0 24px; text-align: center; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0 0 16px; text-align: center; }
    .card-box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: block; margin: 0 auto 16px; max-width: 760px; padding: 24px 16px; }
    ul { list-style: none; margin: 0; padding: 0; }
    .tiles { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); text-align: center; }
    .tiles li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); overflow-wrap: anywhere; padding: 14px 8px; }
    .tiles b { display: block; font-size: 1.15rem; }
    .bars { display: grid; gap: 14px; }
    .bars li { display: grid; gap: 4px 12px; grid-template-columns: 1fr auto; }
    .bars i { background: var(--u-surface-inset); border-radius: 999px; grid-column: 1 / -1; height: 14px; overflow: hidden; }
    .bars em { background: #f7931a; border-radius: 999px; display: block; height: 100%; min-width: 3px; }
    .quiet { color: var(--u-text-secondary); margin: 12px auto 0; max-width: 760px; text-align: center; }
    .from { margin: 8px 0 0; overflow-wrap: anywhere; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
    dl { margin: 8px 0 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
  standalone: true,
  imports: [CommonModule, CoinsMadeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UtxoSetComponent implements OnInit,OnDestroy {
 private state=new BehaviorSubject<UtxoViewModel>({kind:'loading'});readonly vm$:Observable<UtxoViewModel>=this.state.asObservable();private subscription?:Subscription;
 constructor(@Inject(UtxoEvidenceService) private api:UtxoEvidenceService,@Inject(SeoService) private seo:SeoService,@Optional() @Inject(StateService) network?:StateService){this.seo.setTitle('Coin supply');this.bitcoin=(network?.network||network?.env?.ROOT_NETWORK||'mainnet')==='mainnet';}
 /** Real bitcoins get the picture, so nothing is missing when the counts are. */
 readonly bitcoin:boolean;
 kind(type:unknown):string{return new Map(Object.entries(KINDS)).get(String(type).toLowerCase())??String(type);}
 share(value:unknown):string{const n=Number(value);return value!==null&&value!==undefined&&Number.isFinite(n)&&n>=0&&n<=100?(n>0&&n<0.1?'under 0.1%':Math.round(n*10)/10+'%'):'Not known';}
 wide(value:unknown):string{const n=Number(value);return Number.isFinite(n)?Math.min(100,Math.max(0,n))+'%':'0%';}
 checkpointBtc(value:unknown):string{return typeof value==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(value)&&BigInt(value)<=2100000000000000n?atomicToDisplay(value,8):'Not reported';}
 ngOnInit(){this.subscription=combineLatest([this.api.watch$('/api/v1/utxo-set/checkpoints'),this.api.watch$('/api/v1/utxo-set/distribution'),this.api.watch$('/api/v1/utxo-set/protocols'),this.api.watch$('/api/v1/utreexo/roots')]).subscribe(([checkpoints,distribution,protocol,utreexo])=>{
  const parts=[checkpoints,distribution,protocol,utreexo],labels=['Checkpoints','Groups','Protocols','Utreexo'];const unavailable=parts.flatMap((p,i)=>p.kind==='unavailable'?[labels[i]+': '+p.message]:[]);
  if(parts.every(p=>p.kind==='unavailable')){this.state.next({kind:'error',message:unavailable.join(' '),unavailable});return;}
  if(parts.every(p=>p.kind==='loading')){this.state.next({kind:'loading'});return;}
  const disclosures=parts.flatMap((p,i)=>p.kind==='available'&&p.message?[labels[i]+': '+p.message]:[]);
  this.state.next({kind:'ready',checkpoints:checkpoints.value?.checkpoints,valueCohorts:distribution.value?.valueCohorts,scriptTypes:distribution.value?.scriptTypes,protocolUtxos:protocol.value??undefined,utreexo:utreexo.value??undefined,unavailable,disclosures});
 });}
 ngOnDestroy(){this.subscription?.unsubscribe();}
}
