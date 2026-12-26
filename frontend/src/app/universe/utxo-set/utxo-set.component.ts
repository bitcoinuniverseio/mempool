import { ChangeDetectionStrategy,Component,Inject,OnInit,OnDestroy,Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BehaviorSubject,Observable,combineLatest,distinctUntilChanged,of,startWith,Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { CoinsMadeComponent } from './coins-made';
import { UtxoEvidence,UtxoEvidenceService } from './utxo-evidence.service';
import { SUPPLY_STYLES, kind, share, sizesOf, tooOld, wide } from './supply-look';
import { atomicToDisplay } from '../portfolio/shared/exact';
interface UtxoViewModel {kind:'loading'|'ready'|'error';checkpoints?:any[];countedAt?:number;valueCohorts?:any[];scriptTypes?:any[];protocolUtxos?:any;utreexo?:any;message?:string;unavailable?:string[];disclosures?:string[];}
@Component({
  selector: 'app-utxo-set',
  templateUrl: './utxo-set.component.html',
  styles: [SUPPLY_STYLES],
  standalone: true,
  imports: [CommonModule, CoinsMadeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UtxoSetComponent implements OnInit,OnDestroy {
 private state=new BehaviorSubject<UtxoViewModel>({kind:'loading'});readonly vm$:Observable<UtxoViewModel>=this.state.asObservable();private subscription?:Subscription;
 constructor(@Inject(UtxoEvidenceService) private api:UtxoEvidenceService,@Inject(SeoService) private seo:SeoService,@Optional() @Inject(StateService) private network?:StateService){this.seo.setTitle('Coin supply');this.bitcoin=(network?.network||network?.env?.ROOT_NETWORK||'mainnet')==='mainnet';}
 /** Real bitcoins get the picture, so nothing is missing when the counts are. */
 readonly bitcoin:boolean;
 readonly kind=kind;
 readonly sizes=sizesOf;
 readonly share=share;
 readonly wide=wide;
 checkpointBtc(value:unknown):string{return typeof value==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(value)&&BigInt(value)<=2100000000000000n?atomicToDisplay(value,8):$localize`:@@mempool.time.not-reported:Not reported`;}
 ngOnInit(){this.subscription=combineLatest([this.api.watch$('/api/v1/utxo-set/checkpoints'),this.api.watch$('/api/v1/utxo-set/distribution'),this.api.watch$('/api/v1/utxo-set/protocols'),this.api.watch$('/api/v1/utreexo/roots'),(this.network?.chainTip$??of(0)).pipe(startWith(0),distinctUntilChanged())]).subscribe(([...answers])=>{
  const tip=answers.pop() as number;
  const parts=(answers as UtxoEvidence[]).map(p=>p.kind==='available'&&tooOld(p.value,tip)?{kind:'unavailable' as const,value:null,message:$localize`:@@mempool.common.off:Not available right now.`}:p),[checkpoints,distribution,protocol,utreexo]=parts,labels=['Checkpoints','Groups','Protocols','Utreexo'];const unavailable=parts.flatMap((p,i)=>p.kind==='unavailable'?[labels[i]+': '+p.message]:[]);
  if(parts.every(p=>p.kind==='unavailable')){this.state.next({kind:'error',message:unavailable.join(' '),unavailable});return;}
  if(parts.every(p=>p.kind==='loading')){this.state.next({kind:'loading'});return;}
  const disclosures=parts.flatMap((p,i)=>p.kind==='available'&&p.message?[labels[i]+': '+p.message]:[]);
  this.state.next({kind:'ready',checkpoints:checkpoints.value?.checkpoints,countedAt:distribution.value?.blockHeight,valueCohorts:distribution.value?.valueCohorts?.map((c:any)=>({value_band:c.label,percent_of_supply:c.supplyPercentage})),scriptTypes:distribution.value?.scriptTypes,protocolUtxos:protocol.value??undefined,utreexo:utreexo.value??undefined,unavailable,disclosures});
 });}
 ngOnDestroy(){this.subscription?.unsubscribe();}
}
