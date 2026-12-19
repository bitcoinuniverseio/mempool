import { ElectrsApiService } from '@app/services/electrs-api.service';
import { OnchainPreview, onchainPreview, parseInscriptionId } from './onchain-preview';
import { assetRouteContext$, assetRouteState$ } from '../asset-route-context';
import {
  NamesAssetViewState,
  NAMES_INSCRIPTION_ID,
  namesAssetState$,
  namesObservationState$,
} from '../names-explorer-asset';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  Optional,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import {
  Observable,
  Subscription,
  switchMap,
  combineLatest,
  of,
  shareReplay,
  catchError,
  Subject,
  startWith,
  defer,
  take,
  map,
  distinctUntilChanged,
} from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { BookmarkButtonComponent } from '@app/universe/bookmark-button/bookmark-button.component';
import {
  OrdInscriptionView,
  ExplorerNetwork,
} from '@app/universe/universe.types';
import {
  AssetViewState,
  assetState$,
  ASSET_LOOKUP_GATEWAY_RESPONSE_MS,
  assetStatusMessage,
  assetTone,
  utcFromSeconds,
} from '@app/universe/asset-lookup';
import {
  formatAtomicAmount,
  shortenIdentifier,
} from '@app/universe/universe-evidence';

const INSCRIPTION_ID = /^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$/;
const INSCRIPTION_NUMBER = /^-?(0|[1-9][0-9]{0,18})$/;

/**
 * One inscription, as the first-party ord authority reports it.
 *
 * The page never renders inscription content. Rendering arbitrary inscribed
 * data would mean executing whatever a stranger put on chain inside the
 * explorer's own origin, and no view is worth that.
 */
@Component({
  selector: 'app-universe-inscription',
  standalone: true,
  imports: [CommonModule, RouterModule, BookmarkButtonComponent],
  templateUrl: './inscription.component.html',
  styleUrls: ['./inscription.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InscriptionComponent implements OnInit, OnDestroy {
  state$: Observable<AssetViewState<OrdInscriptionView>>;
  namesState$: Observable<NamesAssetViewState>;

  readonly shorten = shortenIdentifier;
  readonly statusMessage = assetStatusMessage;
  readonly tone = assetTone;
  readonly utc = utcFromSeconds;
  readonly amount = formatAtomicAmount;

  previewFailed = false;
  copiedId = false;
  /** Inert preview decoded from the reveal transaction, keyed by inscription id. */
  onchain: { id: string; preview: OnchainPreview | null; url: string | null; done: boolean } | null = null;

  private readonly namesRetryTrigger$ = new Subject<void>();
  private readonly retryTrigger$ = new Subject<void>();
  private visitSubscription?: Subscription;

  constructor(
    private route: ActivatedRoute,
    public api: UniverseApiService,
    private local: UniverseLocalService,
    private seo: SeoService,
    @Optional() private router?: Router,
    @Optional() private cdr?: ChangeDetectorRef,
    @Optional() private electrs?: ElectrsApiService
  ) {}

  /**
   * Starts (once per id) decoding the content from the reveal transaction and
   * returns what is known so far. Images become a blob: URL shown in an <img>,
   * so nothing on chain ever runs inside the explorer.
   */
  onchainFor(id: string): { id: string; preview: OnchainPreview | null; url: string | null; done: boolean } | null {
    if (this.onchain?.id === id) {return this.onchain;}
    this.releaseOnchainUrl();
    const parsed = parseInscriptionId(id);
    if (!parsed || !this.electrs) {
      this.onchain = { id, preview: null, url: null, done: true };
      return this.onchain;
    }
    const entry: { id: string; preview: OnchainPreview | null; url: string | null; done: boolean } = { id, preview: null, url: null, done: false };
    this.onchain = entry;
    this.electrs.getTransaction$(parsed.txid).pipe(take(1)).subscribe({
      next: (tx) => {
        if (this.onchain !== entry) {return;}
        const preview = onchainPreview(tx?.vin as { witness?: string[] }[], parsed.index);
        let url: string | null = null;
        if (preview?.kind === 'image' && typeof URL !== 'undefined' && URL.createObjectURL) {
          url = URL.createObjectURL(new Blob([preview.bytes as BlobPart], { type: preview.contentType }));
        }
        this.onchain = { id, preview, url, done: true };
        this.cdr?.markForCheck();
      },
      error: () => {
        if (this.onchain !== entry) {return;}
        this.onchain = { id, preview: null, url: null, done: true };
        this.cdr?.markForCheck();
      },
    });
    return entry;
  }

  private releaseOnchainUrl(): void {
    if (this.onchain?.url && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      URL.revokeObjectURL(this.onchain.url);
    }
  }

  ngOnInit(): void {
    const reference$ = this.route.paramMap.pipe(
      map((params) => (params.get('reference') || '').trim()),
      distinctUntilChanged()
    );
    const network$ = defer(() => this.api.selectedNetwork$()).pipe(
      catchError(() => of(null))
    );
    const ordinaryEqual = (
      a: { reference: string; network: ExplorerNetwork | null },
      b: { reference: string; network: ExplorerNetwork | null }
    ): boolean => a.reference === b.reference && a.network === b.network;
    const ordinaryContext$ = assetRouteContext$(
      combineLatest([reference$, network$]).pipe(
        map(([reference, network]) => ({ reference, network })),
        distinctUntilChanged(ordinaryEqual)
      ),
      this.router
    );
    this.state$ = this.retryTrigger$.pipe(
      startWith(undefined),
      switchMap(() =>
        assetRouteState$(
          ordinaryContext$,
          ({ reference, network }) => {
            this.seo.setTitle(
              `Inscription ${shortenIdentifier(reference, 10)}`
            );
            return assetState$<OrdInscriptionView>(
              reference,
              () => {
                if (network === null) {
                  throw new Error('Unsupported inscription network context');
                }
                return this.api.getInscription$(reference, network);
              },
              {
                firstResponseTimeoutMs:
                  this.api.assetLookupDeadlineMs ??
                  ASSET_LOOKUP_GATEWAY_RESPONSE_MS,
              }
            );
          },
          ({ reference }): AssetViewState<OrdInscriptionView> => ({
            kind: 'loading',
            reference,
          }),
          ({ reference }): AssetViewState<OrdInscriptionView> => ({
            kind: 'unavailable',
            reference,
          }),
          ordinaryEqual
        )
      ),
      shareReplay({ bufferSize: 1, refCount: true })
    );
    const protocols$ = this.route.queryParamMap.pipe(
      map((query) => query.getAll('protocol')),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b))
    );
    const namesEqual = (
      a: {
        reference: string;
        network: ExplorerNetwork | null;
        protocols: string[];
      },
      b: {
        reference: string;
        network: ExplorerNetwork | null;
        protocols: string[];
      }
    ): boolean =>
      ordinaryEqual(a, b) &&
      JSON.stringify(a.protocols) === JSON.stringify(b.protocols);
    const namesContext$ = assetRouteContext$(
      combineLatest([reference$, protocols$, network$]).pipe(
        map(([reference, protocols, network]) => ({
          reference,
          protocols,
          network,
        })),
        distinctUntilChanged(namesEqual)
      ),
      this.router
    );
    this.namesState$ = this.namesRetryTrigger$.pipe(
      startWith(undefined),
      switchMap(() =>
        assetRouteState$(
          namesContext$,
          ({
            reference,
            protocols,
            network,
          }): Observable<NamesAssetViewState> => {
            if (!protocols.includes('names')) {
              return of({ kind: 'absent' });
            }
            if (protocols.length !== 1 || protocols[0] !== 'names') {
              return of({
                kind: 'unavailable',
                reason:
                  'Names context query must be a single protocol=names value.',
              });
            }
            if (!NAMES_INSCRIPTION_ID.test(reference)) {
              return of({
                kind: 'unavailable',
                reason: 'Names details require an exact inscription id.',
              });
            }
            if (network === null) {
              return of({
                kind: 'unavailable',
                reason: 'The selected Names network context is unavailable.',
              });
            }
            return namesAssetState$(
              this.api.getNamesObject$(reference, network),
              reference,
              network
            );
          },
          ({ protocols }): NamesAssetViewState =>
            protocols.includes('names')
              ? { kind: 'loading' }
              : { kind: 'absent' },
          (): NamesAssetViewState => ({
            kind: 'unavailable',
            reason: 'The selected Names network context is unavailable.',
          }),
          namesEqual,
          (state) => namesObservationState$(state)
        )
      ),
      shareReplay({ bufferSize: 1, refCount: true })
    );

    this.visitSubscription = this.state$.subscribe((state) => {
      if (state.kind !== 'ready' || !state.result?.value) {
        return;
      }
      const inscription = state.result.value;
      this.local.recordVisit({
        chain: 'bitcoin',
        network: this.api.network,
        kind: 'inscription',
        value: inscription.id,
        path: this.networkPath(`/inscription/${inscription.id}`),
        label: `Inscription ${inscription.numberAtomic}`,
      });
    });
  }

  retryNames(): void {
    this.namesRetryTrigger$.next();
  }

  retry(): void {
    this.retryTrigger$.next();
  }

  ngOnDestroy(): void {
    this.visitSubscription?.unsubscribe();
    this.releaseOnchainUrl();
  }

  static valid(reference: string): boolean {
    return INSCRIPTION_ID.test(reference) || INSCRIPTION_NUMBER.test(reference);
  }

  /** The output the inscription currently sits on, so it can be opened directly. */
  outpointRoute(satpoint: string | null): string[] | null {
    if (!satpoint) {
      return null;
    }
    const parts = satpoint.split(':');
    if (parts.length !== 3) {
      return null;
    }
    const [txid, vout] = parts;
    if (!/^[0-9a-f]{64}$/.test(txid) || !/^(0|[1-9][0-9]{0,9})$/.test(vout)) {
      return null;
    }
    return [this.networkPath('/outpoint'), txid, vout];
  }

  /** The transaction that revealed this inscription, taken from its own id. */
  revealTxid(id: string): string | null {
    return INSCRIPTION_ID.test(id) ? id.slice(0, 64) : null;
  }

  networkPath(path: string): string {
    return (
      (this.api.network === 'mainnet' ? '' : '/' + this.api.network) + path
    );
  }

  charmLabel(charm: string): string {
    return charm.replace(/[_-]+/g, ' ');
  }

  /**
   * Inert raster preview URL only for safe raster formats (PNG, JPEG, WebP,
   * GIF, BMP, AVIF). Never renders SVG, HTML, or executable content inline.
   */
  safeRasterPreviewUrl(inscription: OrdInscriptionView): string | null {
    if (this.previewFailed || !inscription?.contentType) {
      return null;
    }
    const baseType = inscription.contentType.split(';')[0].trim().toLowerCase();
    if (!/^image\/(png|jpe?g|webp|gif|bmp|avif)$/.test(baseType)) {
      return null;
    }
    return this.api.inscriptionPreviewUrl('bitcoin', this.api.network, inscription.id);
  }

  /** "image/png" -> "PNG image", "text/plain;charset=utf-8" -> "Text". */
  typeLabel(contentType: string | null | undefined): string {
    const base = (contentType || '').split(';')[0].trim().toLowerCase();
    if (!base) {return 'File';}
    const [group, sub = ''] = base.split('/');
    const name = sub.replace(/^x-/, '').replace(/\+xml$/, '').split(/[.+-]/)[0].toUpperCase();
    if (group === 'image') {return `${name} image`;}
    if (group === 'video') {return `${name} video`;}
    if (group === 'audio') {return `${name} audio`;}
    if (base === 'text/plain') {return 'Text';}
    if (base === 'application/json') {return 'JSON';}
    if (base === 'text/html') {return 'Web page';}
    return name || 'File';
  }

  sizeLabel(bytes: string | number | null | undefined): string {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) {return '';}
    if (n < 1024) {return `${n} B`;}
    if (n < 1024 * 1024) {return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;}
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  }

  onPreviewError(): void {
    this.previewFailed = true;
    this.cdr?.markForCheck();
  }

  copyInscriptionId(id: string): void {
    if (!id || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    navigator.clipboard.writeText(id).then(() => {
      this.copiedId = true;
      this.cdr?.markForCheck();
      setTimeout(() => {
        this.copiedId = false;
        this.cdr?.markForCheck();
      }, 1500);
    }).catch(() => {});
  }
}
