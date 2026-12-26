import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StateService } from '@app/services/state.service';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subscription, catchError, combineLatest, of, switchMap, startWith, distinctUntilChanged } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { TaprootAssetGroup, TaprootAssetItem } from '@app/universe/universe.types';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ASSET_STYLES, AssetsHeadComponent, AssetsPictureComponent } from './assets-look';
import { PageStateComponent } from '../page-state/page-state.component';
import { sourceOff } from '../page-state/source-off';
import { formatAtomicAmount } from '../universe-evidence';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const genesis: Record<string, string> = {
  mainnet: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  signet: '00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6',
  testnet: '000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943',
  testnet4: '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
  regtest: '0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206',
};

interface TaprootViewModel {
  readonly kind: 'loading' | 'ready' | 'detail' | 'error';
  readonly assets?: TaprootAssetItem[];
  readonly groups?: TaprootAssetGroup[];
  readonly selected?: TaprootAssetItem;
  /** No source is connected, which is not a failed read. */
  readonly off?: boolean;
}

@Component({
  selector: 'app-taproot-assets',
  templateUrl: './taproot-assets.component.html',
  styles: [ASSET_STYLES + `
    .ask { display: grid; gap: 12px; margin: 0 auto; max-width: 480px; text-align: center; width: 100%; }
    .state { font-weight: 700; margin: 0; }
    .state.good { color: var(--u-state-proven); }
    .price { font-size: clamp(1.6rem, 7vw, 2.4rem); font-weight: 700; line-height: 1.15; }
    .state.bad { color: var(--u-state-unavailable); }
    h3 { font-size: 1.2rem; }
    .pick { cursor: pointer; }
    input:focus-visible + .pick { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
    .ask { position: relative; }
    .card-box > h2 { text-align: center; }
    .card-box > .quiet { margin-top: 12px; text-align: center; }
    @media (min-width: 640px) { .two { grid-template-columns: 1fr 1fr; } }
  `],
  standalone: true,
  imports: [FactListComponent, RelativeUrlPipe, CommonModule, RouterModule, FormsModule, AssetsHeadComponent, AssetsPictureComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaprootAssetsComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    off: $localize`:@@mempool.asset.off:The tokens are not loading right now.`,
    split: $localize`:@@mempool.asset.split-money:Can be split, like money`,
    canSplit: $localize`:@@mempool.asset.split:Can be split`,
    unique: $localize`:@@mempool.asset.unique:One of a kind`,
    token: $localize`:@@mempool.asset.w-token:token`,
    tokens: $localize`:@@mempool.asset.w-tokens:tokens`,
    another: $localize`:@@mempool.asset.another:Choose another file`,
    choose: $localize`:@@mempool.asset.choose:Choose file`,
    real: $localize`:@@mempool.asset.real:The token is real`,
    invalid: $localize`:@@mempool.asset.invalid:The proof is not valid`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    unavailable: $localize`:@@mempool.common.off:Not available right now.`,
    unknown: $localize`:@@mempool.nodes.unknown:Not known`,
  };
  private readonly state = new BehaviorSubject<TaprootViewModel>({ kind: 'loading' });
  readonly vm$: Observable<TaprootViewModel> = this.state.asObservable();
  private readonly again = new BehaviorSubject<void>(undefined);
  proofAssetId = '';
  proofData = '';
  readonly proofState = new BehaviorSubject<{kind: 'idle'|'loading'|'valid'|'invalid'|'unavailable'; message?: string; result?: any}>({kind:'idle'});
  private read?: Subscription;
  private proofRequest?: Subscription;
  private generation = 0;

  constructor(
    private api: UniverseApiService,
    private route: ActivatedRoute,
    private seo: SeoService,
    private networkState: StateService,
  ) {
    this.seo.setTitle('Taproot Assets');
  }

  amount(a: TaprootAssetItem): string { return formatAtomicAmount(a.totalAmountAtomic) || $localize`:@@mempool.nodes.unknown:Not known`; }
  retry(): void { this.again.next(); }
  /** The file as text, which is how the server takes it. */
  async readFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0]; input.value = '';
    if (!file) { return; }
    this.invalidateProof(); this.proofData = ''; const generation = this.generation;
    if (!file.size || file.size > 786432) { this.proofState.next({ kind: 'invalid', message: $localize`:@@mempool.asset.bad-size:This file is empty or too big for a proof.` }); return; }
    const bytes = new Uint8Array(await file.arrayBuffer()); let text = '';
    for (let i = 0; i < bytes.length; i += 8192) { text += String.fromCharCode(...bytes.subarray(i, i + 8192)); }
    if (generation === this.generation) { this.proofData = btoa(text); this.proofState.next({ kind: 'idle' }); }
  }

  ngOnInit(): void {
    this.read = combineLatest([this.route.paramMap, this.again, this.networkState.networkChanged$.pipe(startWith(this.networkState.network), distinctUntilChanged())]).pipe(
      switchMap(([params]) => {
        this.state.next({kind:'loading'});
        this.invalidateProof(); this.proofData = '';
        const assetId = params.get('assetId');
        this.proofAssetId = assetId || '';
        if (assetId) {
          return this.api.getTaprootAsset$(assetId).pipe(
            switchMap((asset) => of<TaprootViewModel>({ kind: 'detail', selected: asset })),
            catchError((error) => of<TaprootViewModel>({ kind: 'error', off: sourceOff(error) }))
          );
        }
        // No per-read fallback: a directory the source could not answer is an
        // error, not an empty directory. The two are different facts, and the
        // page has an error state for the first.
        return combineLatest([
          this.api.getTaprootAssets$(),
          this.api.getTaprootAssetGroups$(),
        ]).pipe(
          switchMap(([assetsData, groupsData]) => of<TaprootViewModel>({
            kind: 'ready',
            assets: assetsData.assets,
            groups: groupsData.groups,
          })),
          catchError((error) => of<TaprootViewModel>({ kind: 'error', off: sourceOff(error) }))
        );
      })
    ).subscribe((vm) => this.state.next(vm));
  }

  invalidateProof(): void {
    this.generation++; this.proofRequest?.unsubscribe(); this.proofState.next({kind:'idle'});
  }
  verifyProof(): void {
    this.invalidateProof();
    const id = this.proofAssetId.trim().toLowerCase(), proof = this.proofData.replace(/[ \t\r\n]/g, '');
    if (!/^[0-9a-f]{64}$/.test(id) || !proof || this.proofData.length > 1048576 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(proof)) {
      this.proofState.next({kind:'invalid',message:$localize`:@@mempool.asset.need-both:Enter the 64-character token ID and choose its proof file.`}); return;
    }
    const generation = this.generation, network = this.api.network;
    const selectedNetwork = network || 'mainnet';
    const binary = atob(proof);
    if (btoa(binary) !== proof) { this.proofState.next({kind:'invalid',message:$localize`:@@mempool.asset.no-proof:This file is not a proof.`}); return; }
    const proofHash = bytesToHex(sha256(Uint8Array.from(binary, character => character.charCodeAt(0))));
    this.proofState.next({kind:'loading'});
    this.proofRequest = this.api.verifyTaprootProof$(id, proof).subscribe({
      next: result => {
        if (generation !== this.generation || this.api.network !== network) return;
        const anchor = result?.anchor, source = result?.source;
        if (result?.valid === true && result.stage === 'verified' && result.asset_id === id &&
            result.proof_sha256 === proofHash && result.network === selectedNetwork && source?.network === selectedNetwork &&
            !!genesis[selectedNetwork] && source.genesis_hash === genesis[selectedNetwork] &&
            /^[0-9a-f]{64}$/.test(source.block_hash || '') && source.tapd_block_hash === source.block_hash &&
            Number.isSafeInteger(source.block_height) && source.block_height >= anchor?.block_height && source.tapd_block_height === source.block_height &&
            typeof source.tapd_version === 'string' && source.tapd_version.length > 0 && Number.isFinite(Date.parse(source.observed_at)) &&
            /^[0-9a-f]{64}$/.test(anchor?.txid || '') && /^[0-9a-f]{64}$/.test(anchor?.block_hash || '') &&
            Number.isSafeInteger(anchor?.block_height) && anchor.block_height >= 0) {
          this.proofState.next({kind:'valid',result,message:'The owned verifier checked this proof and its Bitcoin block anchor.'});
        } else if (result?.valid === false && ['invalid-proof','asset-mismatch','anchor-mismatch','invalid-input'].includes(result.stage)) {
          this.proofState.next({kind:'invalid'});
        } else this.proofState.next({kind:'unavailable',message:'No complete, matching proof verdict is available.'});
      },
      error: error => {
        if (generation !== this.generation || this.api.network !== network) return;
        this.proofState.next({kind:error?.status===400?'invalid':'unavailable',message:error?.status===400?undefined:$localize`:@@mempool.common.off:Not available right now.`});
      },
    });
  }
  ngOnDestroy(): void { this.invalidateProof(); this.read?.unsubscribe(); }
}
