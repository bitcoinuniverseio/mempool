import { ElectrsApiService } from '@app/services/electrs-api.service';
import { OnchainPreview, onchainPreview, parseInscriptionId } from './onchain-preview';
import { OnwardLink, onwardLinks } from './onward-links';
import { ArtworkParts, artworkParts } from './artwork-parts';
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
  timer,
} from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { BookmarkButtonComponent } from '@app/universe/bookmark-button/bookmark-button.component';
import { LastSaleComponent } from '@app/universe/sale-receipt/last-sale.component';
import { OwnerHistoryComponent } from '@app/universe/sale-receipt/owner-history.component';
import { TrailComponent, TrailStep, trailShort } from '@app/universe/trail/trail.component';
import { cropToSubject } from '@app/universe/art/art-crop';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import { inscriptionArt } from '@app/universe/hub/universe-hub.service';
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

/** What the reveal transaction itself says, read straight from the chain. */
export interface OnchainEntry {
  id: string;
  preview: OnchainPreview | null;
  url: string | null;
  done: boolean;
  /** Block the reveal confirmed in, or null while unconfirmed or unknown. */
  height: number | null;
  /** Block time in seconds. */
  time: number | null;
}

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
  imports: [CommonModule, RouterModule, BookmarkButtonComponent, TrailComponent, HubArtComponent, LastSaleComponent, OwnerHistoryComponent],
  templateUrl: './inscription.component.html',
  styleUrls: ['../hub/pages/collection-page.component.scss', './inscription.component.scss'],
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

  /** True once the index has kept the page waiting; the page then stops showing placeholders. */
  slow$: Observable<boolean> = of(false);
  previewFailed = false;
  copiedId = false;
  pixelArt = false;
  /** Zoomed copy of a trait layer, for the art it was made from. */
  stageCrop: { readonly for: string; readonly url: string } | null = null;
  lightArt = false;
  private onwardCache: { entry: OnchainEntry | null; id: string; links: OnwardLink[] } | null = null;
  private trailCache: { key: string; steps: TrailStep[] } | null = null;
  /** Inert preview decoded from the reveal transaction, keyed by inscription id. */
  onchain: OnchainEntry | null = null;
  /** What the artwork's own code is made of, keyed by inscription id. */
  private parts: { readonly id: string; readonly value: ArtworkParts } | null = null;
  /** The inscription whose full list of parts was opened. */
  allPartsOf: string | null = null;

  private readonly namesRetryTrigger$ = new Subject<void>();
  private readonly retryTrigger$ = new Subject<void>();
  private visitSubscription?: Subscription;

  constructor(
    public route: ActivatedRoute,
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
  onchainFor(id: string): OnchainEntry | null {
    if (this.onchain?.id === id) {return this.onchain;}
    this.releaseOnchainUrl();
    const parsed = parseInscriptionId(id);
    if (!parsed || !this.electrs) {
      this.onchain = { id, preview: null, url: null, done: true, height: null, time: null };
      return this.onchain;
    }
    const entry: OnchainEntry = { id, preview: null, url: null, done: false, height: null, time: null };
    this.onchain = entry;
    this.electrs.getTransaction$(parsed.txid).pipe(take(1)).subscribe({
      next: (tx) => {
        if (this.onchain !== entry) {return;}
        const vin = tx?.vin as { witness?: string[] }[];
        const preview = onchainPreview(vin, parsed.index);
        void artworkParts(vin, parsed.index, id).then((value) => {
          if (!value || this.onchain?.id !== id) {return;}
          this.parts = { id, value };
          this.cdr?.markForCheck();
        }, () => undefined);
        let url: string | null = null;
        if (preview?.kind === 'image' && typeof URL !== 'undefined' && URL.createObjectURL) {
          url = URL.createObjectURL(new Blob([preview.bytes as BlobPart], { type: preview.contentType }));
        }
        const status = (tx as { status?: { confirmed?: boolean; block_height?: number; block_time?: number } } | null)?.status;
        this.onchain = {
          id, preview, url, done: true,
          height: status?.confirmed && Number.isFinite(status.block_height) ? Number(status.block_height) : null,
          time: status?.confirmed && Number.isFinite(status.block_time) ? Number(status.block_time) : null,
        };
        this.cdr?.markForCheck();
      },
      error: () => {
        if (this.onchain !== entry) {return;}
        this.onchain = { id, preview: null, url: null, done: true, height: null, time: null };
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
    this.slow$ = this.state$.pipe(
      map((state) => state.kind === 'loading'),
      distinctUntilChanged(),
      switchMap((loading) =>
        loading ? timer(2500).pipe(map(() => true), startWith(false)) : of(false)
      )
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

  /** An inscription id the page can still show from the chain itself, or null. */
  chainId(reference: string | null | undefined): string | null {
    return reference && INSCRIPTION_ID.test(reference) ? reference : null;
  }

  /** The artwork to show: decoded from the chain first, then the inert preview. */
  artFor(onchain: OnchainEntry | null, inscription: OrdInscriptionView | null): string | null {
    if (onchain?.url) {return onchain.url;}
    if (!onchain?.done || !inscription) {return null;}
    return this.safeRasterPreviewUrl(inscription);
  }

  /** When it was created, in milliseconds, from the index or the chain. */
  createdMs(inscription: OrdInscriptionView | null, onchain: OnchainEntry | null): number | null {
    const seconds = Number(inscription?.timestampAtomic ?? onchain?.time ?? NaN);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  }

  parentArt(id: string): string {
    return inscriptionArt(id);
  }

  /** What this artwork is made of, or null when it is a plain picture or text. */
  partsFor(id: string): ArtworkParts | null {
    const parts = this.parts?.id === id ? this.parts.value : null;
    return parts && (parts.delegate || parts.uses.length || parts.outside.length || parts.noOutside || parts.changes) ? parts : null;
  }

  /** Only small pictures come back, so a library is never downloaded as one. */
  partArt(id: string): string | null {
    return this.api.inscriptionPreviewUrl('bitcoin', this.api.network, id);
  }

  /** File name for saving decoded artwork, e.g. "abc…i0.png". */
  saveName(id: string, contentType: string | null | undefined): string {
    const sub = (contentType || '').split(';')[0].split('/')[1] || 'bin';
    const ext = sub.replace(/^x-/, '').replace(/\+xml$/, '').replace('jpeg', 'jpg').split(/[.+-]/)[0] || 'bin';
    return `inscription-${id}.${ext}`;
  }

  /** Small artwork is pixel art: keep its edges crisp when scaled up. */
  onArtLoad(event: Event, source?: string | null): void {
    const img = event.target as HTMLImageElement | null;
    if (img?.src.startsWith('data:')) { return; }
    this.pixelArt = !!img && img.naturalWidth > 0 && img.naturalWidth <= 256;
    // A trait layer is zoomed to its subject so the stage is not an empty canvas.
    const crop = source ? cropToSubject(img) : null;
    this.stageCrop = crop?.kind === 'crop' && source ? { for: source, url: crop.url } : null;
    // Light art (white on transparent) sits on the dark canvas; everything else on the light one.
    this.lightArt = !!crop && crop.kind !== 'empty' && crop.light;
    if (this.stageCrop) { this.pixelArt = true; }
    this.cdr?.markForCheck();
  }

  /** The same inscription in the other Universe apps. */
  onwardFor(id: string, entry: OnchainEntry | null): OnwardLink[] {
    if (this.onwardCache?.id === id && this.onwardCache.entry === entry) {return this.onwardCache.links;}
    const links = onwardLinks({
      id,
      network: this.api.network,
      text: entry?.preview?.kind === 'text' ? entry.preview.text : null,
      revealHeight: entry?.height ?? null,
    });
    this.onwardCache = { entry, id, links };
    return links;
  }

  /** Block, then the reveal transaction, then this inscription. */
  trailFor(id: string, number: string | null, height: string | number | null, image: string | null): TrailStep[] {
    const key = `${id}|${number}|${height}|${image}`;
    if (this.trailCache?.key === key) {return this.trailCache.steps;}
    const steps: TrailStep[] = [];
    if (height !== null && height !== undefined && height !== '') {
      steps.push({ kind: 'block', label: String(height), link: [this.networkPath('/block'), String(height)] });
    }
    const txid = this.revealTxid(id);
    if (txid) {
      steps.push({ kind: 'tx', label: trailShort(txid, 4), link: [this.networkPath('/tx'), txid] });
    }
    steps.push({ kind: 'inscription', label: number !== null ? `#${number}` : trailShort(id), image });
    this.trailCache = { key, steps };
    return steps;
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
