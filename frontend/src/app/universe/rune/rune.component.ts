import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Observable, Subject, Subscription, catchError, combineLatest, defer, distinctUntilChanged, map, of, shareReplay, startWith, switchMap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { BookmarkButtonComponent } from '@app/universe/bookmark-button/bookmark-button.component';
import { ExplorerNetwork, OrdRuneView } from '@app/universe/universe.types';
import {
  ASSET_LOOKUP_GATEWAY_RESPONSE_MS,
  AssetViewState,
  applyDivisibility,
  assetState$,
  assetStatusMessage,
  assetTone,
  mintProgressPercent,
  utcFromSeconds,
} from '@app/universe/asset-lookup';
import { assetRouteContext$, assetRouteState$ } from '@app/universe/asset-route-context';
import { formatAtomicAmount, shortenIdentifier } from '@app/universe/universe-evidence';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import { HubToken, UniverseHubService, formatBtc, formatCount, formatSats, inscriptionArt } from '@app/universe/hub/universe-hub.service';

/** A rune name without its spacers, the way the index names it. */
const plainName = (name: string): string => (name || '').replace(/[•.\s]/g, '').toUpperCase();

/**
 * The rune named in the address. Token links were once encoded twice, and those
 * addresses are still in people's bookmarks and messages, so 840000%3A3 is read
 * as 840000:3. No rune name or id contains a percent sign.
 */
export function runeReference(value: string | null): string {
  const reference = (value || '').trim();
  if (!reference.includes('%')) { return reference; }
  try {
    return decodeURIComponent(reference).trim();
  } catch {
    return reference;
  }
}

/**
 * One rune, with its mint terms and current progress stated exactly as the
 * authority reports them.
 *
 * Mint progress is a real ratio out of a real cap. A rune with open terms has
 * no progress and the page says so, rather than showing a bar that means
 * nothing.
 */
@Component({
  selector: 'app-universe-rune',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, BookmarkButtonComponent, HubArtComponent],
  templateUrl: './rune.component.html',
  styleUrls: ['../hub/pages/collection-page.component.scss', './rune.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RuneComponent implements OnInit, OnDestroy {
  state$: Observable<AssetViewState<OrdRuneView>>;
  /** The rune's market row, when the hub ranks it; null otherwise. */
  market$: Observable<HubToken | null> = of(null);
  /** The same row found by the name in the address, so the page has a face before the index answers. */
  known$: Observable<HubToken | null> = of(null);

  readonly shorten = shortenIdentifier;
  readonly statusMessage = assetStatusMessage;
  readonly tone = assetTone;
  readonly utc = utcFromSeconds;
  readonly amount = formatAtomicAmount;
  readonly formatSats = formatSats;
  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
  readonly inscriptionArt = inscriptionArt;

  private visitSubscription?: Subscription;
  private readonly retrySubject = new Subject<void>();
  private copyTimer?: ReturnType<typeof setTimeout>;
  copiedKey: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private api: UniverseApiService,
    private local: UniverseLocalService,
    private seo: SeoService,
    @Optional() private router?: Router,
    @Optional() private cdr?: ChangeDetectorRef,
    @Optional() private hub?: UniverseHubService,
  ) {}

  ngOnInit(): void {
    type Context = { reference: string; network: ExplorerNetwork | null };
    const equal = (previous: Context, current: Context): boolean => previous.reference === current.reference && previous.network === current.network;
    const contexts$ = assetRouteContext$(combineLatest([
      this.route.paramMap.pipe(map(params => runeReference(params.get('reference'))), distinctUntilChanged()),
      defer(() => this.api.selectedNetwork$()).pipe(catchError(() => of(null))),
    ]).pipe(
      map(([reference, network]): Context => ({ reference, network })), distinctUntilChanged(equal),
    ), this.router);
    this.state$ = this.retrySubject.pipe(
      startWith(undefined),
      switchMap(() => assetRouteState$(contexts$, ({ reference, network }) => {
        this.seo.setTitle(`Rune ${reference}`);
        return assetState$<OrdRuneView>(reference, () => {
          if (network === null) {throw new Error('Unsupported asset context');}
          return this.api.getRune$(reference, network);
        }, { firstResponseTimeoutMs: this.api.assetLookupDeadlineMs ?? ASSET_LOOKUP_GATEWAY_RESPONSE_MS });
      }, ({ reference }): AssetViewState<OrdRuneView> => ({ kind: 'loading', reference }),
      ({ reference }): AssetViewState<OrdRuneView> => ({ kind: 'unavailable', reference }), equal)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.market$ = this.state$.pipe(
      map(state => state.kind === 'ready' ? state.result?.value?.id ?? null : null),
      distinctUntilChanged(),
      switchMap(id => !id || !this.hub ? of(null) : this.hub.runes$().pipe(
        map(rows => rows?.find(row => row.id === id) ?? null),
        catchError(() => of(null)),
      )),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.known$ = this.route.paramMap.pipe(
      map(params => runeReference(params.get('reference'))),
      distinctUntilChanged(),
      switchMap(reference => !reference || !this.hub ? of(null) : this.hub.runes$().pipe(
        map(rows => rows?.find(row => row.id === reference || plainName(row.name) === plainName(reference)) ?? null),
        catchError(() => of(null)),
      )),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.visitSubscription = this.state$.subscribe((state) => {
      if (state.kind !== 'ready' || !state.result?.value) {return;}
      const rune = state.result.value;
      this.seo.setTitle(rune.spacedRune);
      this.local.recordVisit({
        kind: 'rune',
        value: rune.rune,
        path: `/rune/${rune.rune}`,
        label: rune.spacedRune,
      });
    });
  }

  retry(): void {
    this.retrySubject.next();
  }

  ngOnDestroy(): void {
    this.visitSubscription?.unsubscribe();
    if (this.copyTimer) { clearTimeout(this.copyTimer); }
  }

  copyValue(key: string, value: string): void {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) { return; }
    void navigator.clipboard.writeText(value).then(() => {
      this.copiedKey = key;
      this.cdr?.markForCheck();
      if (this.copyTimer) { clearTimeout(this.copyTimer); }
      this.copyTimer = setTimeout(() => {
        this.copiedKey = null;
        this.cdr?.markForCheck();
      }, 1800);
    }, () => {});
  }

  /** The rune's picture: its parent inscription, else the etching's first inscription. */
  art(rune: OrdRuneView): string | null {
    if (rune.parentInscriptionId) { return inscriptionArt(rune.parentInscriptionId); }
    const txid = rune.etchingTxid?.trim();
    return txid && /^[0-9a-f]{64}$/.test(txid) && !this.isGenesisTxid(txid) ? inscriptionArt(txid + 'i0') : null;
  }

  /** The name split at its spacers, so the heading can wrap between words. */
  nameParts(spaced: string): string[] {
    return (spaced || '').split('•');
  }

  tradeUrl(rune: OrdRuneView): string {
    return 'https://bitcoinuniverse.io/trade/runes/' + encodeURIComponent(rune.rune);
  }

  /** Premine plus everything minted so far, in atomic units. */
  supplyAtomic(rune: OrdRuneView): string {
    try {
      const minted = BigInt(rune.mintsAtomic || '0') * BigInt(rune.terms?.amountAtomic || '0');
      return (BigInt(rune.premineAtomic || '0') + minted).toString();
    } catch {
      return rune.premineAtomic || '0';
    }
  }

  /** A whole-unit amount as a short figure: 100B, 2.4M, 512. */
  compact(atomic: string, rune: OrdRuneView): string {
    const exact = applyDivisibility(atomic || '0', rune.divisibilityAtomic);
    const value = Number(exact.replace(/,/g, ''));
    if (!Number.isFinite(value)) { return exact; }
    if (value >= 1e12) { return (value / 1e12).toFixed(1).replace(/\.0$/, '') + 'T'; }
    return value > 0 && value < 1 ? exact : formatCount(value);
  }

  /** The etching day, in the reader's own calendar. */
  date(seconds: string): string {
    const ms = Number(seconds) * 1000;
    if (!Number.isFinite(ms) || ms <= 0) { return ''; }
    return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  /** Supply figures respect the rune's own divisibility, never a float. */
  scaled(atomic: string, rune: OrdRuneView): string {
    return applyDivisibility(atomic, rune.divisibilityAtomic);
  }

  progress(rune: OrdRuneView): number | null {
    if (this.isUnlimitedCap(rune.terms?.capAtomic)) {
      return null;
    }
    return mintProgressPercent(rune.mintsAtomic, rune.terms?.capAtomic);
  }

  isGenesisTxid(txid?: string | null): boolean {
    return !!txid && /^0{64}$/.test(txid.trim());
  }

  isGenesisTimestamp(timestamp?: string | null): boolean {
    return timestamp === '0' || (!!timestamp && /^0+$/.test(timestamp.trim()));
  }

  isUnlimitedCap(capAtomic?: string | null): boolean {
    if (!capAtomic || !/^\d+$/.test(capAtomic)) {
      return false;
    }
    try {
      return BigInt(capAtomic) >= (1n << 127n);
    } catch {
      return false;
    }
  }

  mintStateLabel(rune: OrdRuneView): string {
    return rune.mintable
      ? $localize`:@@universe.rune.mintable:Open to mint`
      : $localize`:@@universe.rune.closed:Fully minted`;
  }

  mintStateTone(rune: OrdRuneView): string {
    return rune.mintable ? 'pending' : 'proven';
  }

  /** Explains why minting is closed only when the terms actually prove it. */
  mintExplanation(rune: OrdRuneView): string {
    if (rune.mintable) {
      return $localize`:@@universe.rune.mintable-detail:Anyone can still mint this rune.`;
    }
    if (!rune.terms) {
      return $localize`:@@universe.rune.no-terms:This rune was never open to the public. Its creator made the whole supply.`;
    }
    return $localize`:@@universe.rune.closed-detail:Minting is over. No more can be made.`;
  }

  hasHeightWindow(rune: OrdRuneView): boolean {
    return !!(rune.terms?.heightStartAtomic || rune.terms?.heightEndAtomic);
  }

  hasOffsetWindow(rune: OrdRuneView): boolean {
    return !!(rune.terms?.offsetStartAtomic || rune.terms?.offsetEndAtomic);
  }
}
