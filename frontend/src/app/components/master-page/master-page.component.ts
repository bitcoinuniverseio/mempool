import { AfterViewInit, Component, ElementRef, HostListener, OnInit, OnDestroy, Input, ViewChild } from '@angular/core';
import { pageBrandFor } from '@app/universe/page-brand/page-brand';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { NgbDropdown } from '@ng-bootstrap/ng-bootstrap';
import { Env, StateService } from '@app/services/state.service';
import { Observable, filter, map, merge, of, Subscription, debounceTime, distinctUntilChanged, startWith } from 'rxjs';
import { LanguageService } from '@app/services/language.service';
import { EnterpriseService } from '@app/services/enterprise.service';
import { NavigationService } from '@app/services/navigation.service';
import { StorageService } from '@app/services/storage.service';
import { ThemeService } from '@app/services/theme.service';
import { ChainHealthService, ChainHealthState } from '@app/universe/chain-health.service';
import { resolveChainNetwork } from '@app/universe/chain-network';
import { healthServiceSummary, nodeHealthLabel, readHealth } from '@app/universe/multichain-explorer/chain-health';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { mainReady } from '@app/universe/main-ready';
import { UniverseViewportService } from '@app/universe/universe-viewport.service';
import { ChainCapabilityEnvelope, ExplorerChain, ExplorerNetwork } from '@app/universe/universe.types';
import {
  formatExactInteger,
} from '@app/universe/multichain-explorer/multichain-view';
import {
  explorerChainFromUrl,
  explorerSectionRoute,
  explorerSwitchTarget,
} from '@app/universe/universe-chain-routing';

/** Pages with their own tab in the wide top bar; More stays quiet on them. */
const MASTER_TOP_LEVEL_PREFIXES: readonly string[] = ['/portfolio', '/mining', '/pulse', '/mempool', '/blocks'];

@Component({
  selector: 'app-master-page',
  templateUrl: './master-page.component.html',
  styleUrls: ['./master-page.component.scss'],
  standalone: false,
})
export class MasterPageComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() headerVisible = true;
  @Input() footerVisibleOverride: boolean | null = null;

  @ViewChild('navList') navList?: ElementRef<HTMLElement>;
  @ViewChild('chainMenu') chainMenu?: NgbDropdown;

  bookmarkCount$: Observable<number>;
  /** True while a navigation takes longer than a blink (lazy page code, resolvers). */
  routeLoading$: Observable<boolean>;
  currentTheme = 'default';
  private themeSub?: Subscription;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.chainMenu?.close();
  }

  env: Env;
  network$: Observable<string>;
  connectionState$: Observable<number>;
  navCollapsed = false;
  isMobile = window.innerWidth <= 767.98;

  /** The bottom bar opens More upwards; the desktop bar opens it downwards. */
  chainLogo(chain: ExplorerChain): string {
    return chain === 'bitcoin' ? '/resources/universe/chains/bitcoin.svg' : `/resources/universe/chains/${chain}.png`;
  }

  get morePlacement(): string {
    return window.innerWidth >= 992 ? 'bottom-end' : 'top-end';
  }

  /**
   * More lights up for the pages it holds. On wide screens Portfolio, Mining,
   * Pulse and Blocks have their own tabs, so More stays quiet there and only
   * one tab reads as current.
   */
  moreActive(linkActive: boolean): boolean {
    if (!linkActive) {return false;}
    if (window.innerWidth < 992) {return true;}
    const path = this.router.url.split(/[?#]/)[0].replace(/^\/(testnet4?|signet|regtest|dogecoin|zcash)(?=\/|$)/, '');
    return !MASTER_TOP_LEVEL_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
  }
  officialMempoolSpace = this.stateService.env.OFFICIAL_MEMPOOL_SPACE;
  officialMempoolSpaceBuild = this.stateService.isMempoolSpaceBuild;
  urlLanguage: string;
  subdomain = '';
  networkPaths: { [network: string]: string };
  networkPaths$: Observable<Record<string, string>>;
  footerVisible = true;
  user: any = undefined;
  isDropdownVisible: boolean;
  readonly explorerChains: readonly ExplorerChain[] = ['bitcoin', 'dogecoin', 'zcash'];
  activeChain: ExplorerChain = 'bitcoin';
  chainCapabilities$: Observable<ChainCapabilityEnvelope[]>;
  chainHealth$: Observable<ChainHealthState>;
  /** See mainReady: the route waits for the first health reading so the sync notice cannot push it down. */
  mainReady$: Observable<boolean>;

  enterpriseInfo: any;
  enterpriseInfo$: Subscription;
  routeInfo$: Subscription;

  constructor(
    public stateService: StateService,
    private languageService: LanguageService,
    private enterpriseService: EnterpriseService,
    private navigationService: NavigationService,
    private storageService: StorageService,
    private themeService: ThemeService,
    private router: Router,
    public health: ChainHealthService,
    private universeLocal: UniverseLocalService,
    private viewport: UniverseViewportService,
  ) { }

  /** The project's own mark beside the page title, as a CSS variable on <main>. */
  pageBrandStyle: string | null = null;
  currentUrl = '';

  /** The page has a base address, so the plain link would open the start page. */
  skipToMain(event: Event): void {
    const main = document.getElementById('main-content');
    event.preventDefault();
    if (!main) { return; }
    main.setAttribute('tabindex', '-1');
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true });
    main.focus({ preventScroll: true });
    const header = document.querySelector<HTMLElement>('.site-header')?.offsetHeight ?? 0;
    window.scrollTo({ top: Math.max(0, main.getBoundingClientRect().top + window.scrollY - header) });
  }

  private setPageBrand(url: string): void {
    this.currentUrl = url;
    const brand = pageBrandFor(url);
    this.pageBrandStyle = brand ? `--u-page-brand: url('${brand.src}')` : null;
  }

  ngOnInit(): void {
    this.routeLoading$ = this.router.events.pipe(
      filter((e) => e instanceof NavigationStart || e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
      map((e) => e instanceof NavigationStart),
      // Quick navigations never flash a loader; slow ones show it after 150ms.
      debounceTime(150),
      startWith(false),
      distinctUntilChanged(),
    );
    this.env = this.stateService.env;
    this.connectionState$ = this.stateService.connectionState$;
    this.network$ = merge(of(this.stateService.network || ''), this.stateService.networkChanged$);
    this.urlLanguage = this.languageService.getLanguageForUrl();
    this.subdomain = this.enterpriseService.getSubdomain();
    this.navigationService.subnetPaths.subscribe((paths) => {
      this.networkPaths = paths;
      if (this.footerVisibleOverride === null) {
        if (paths.mainnet.indexOf('docs') > -1) {
          this.footerVisible = false;
        } else {
          this.footerVisible = true;
        }
      } else {
        this.footerVisible = this.footerVisibleOverride;
      }
    });
    this.enterpriseInfo$ = this.enterpriseService.info$.subscribe(info => {
      this.enterpriseInfo = info;
    });

    this.refreshAuth();
    this.setDropdownVisibility();
    this.activeChain = explorerChainFromUrl(this.router.url);
    this.setPageBrand(this.router.url);
    this.routeInfo$ = this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
    ).subscribe((event) => {
      this.activeChain = explorerChainFromUrl(event.urlAfterRedirects);
      this.setPageBrand(event.urlAfterRedirects);
      this.revealActiveDestination();
    });

    // The one piece of adaptive behaviour that is not expressible in CSS. See
    // UniverseViewportService: on iOS the software keyboard covers the page
    // rather than shortening it, so no viewport unit knows it is there.
    this.viewport.track();
    this.chainHealth$ = this.health.state$;
    this.chainCapabilities$ = this.chainHealth$.pipe(map(state => state.capabilities));
    this.mainReady$ = mainReady(this.chainHealth$, this.stateService.isBrowser);
    this.bookmarkCount$ = this.universeLocal.bookmarks$.pipe(map((items) => items.length));
    this.themeSub = this.themeService.themeState$.subscribe((state) => {
      this.currentTheme = state.theme;
    });
  }

  cycleTheme(): void {
    this.themeService.cycleTheme();
  }

  get themeLabel(): string {
    switch (this.currentTheme) {
      case 'dark': return $localize`:@@mempool.header.dark:Dark`;
      case 'contrast': return $localize`:@@mempool.header.contrast:Contrast`;
      default: return $localize`:@@mempool.header.light:Light`;
    }
  }

  get themeSwitchLabel(): string {
    return $localize`:@@mempool.header.switch-theme:Switch theme (current: ${this.themeLabel}:theme:)`;
  }

  get themeTitle(): string {
    return $localize`:@@mempool.header.theme:Theme: ${this.themeLabel}:theme:`;
  }

  setDropdownVisibility(): void {
    const networks = [
      this.env.TESTNET_ENABLED,
      this.env.TESTNET4_ENABLED,
      this.env.SIGNET_ENABLED,
      this.env.REGTEST_ENABLED,
      this.env.LIQUID_ENABLED,
      this.env.LIQUID_TESTNET_ENABLED,
      this.env.MAINNET_ENABLED,
    ];
    const enabledNetworksCount = networks.filter((networkEnabled) => networkEnabled).length;
    this.isDropdownVisible = enabledNetworksCount > 1;
  }

  /**
   * The chain currently being explored, in words.
   *
   * The picker used to show only a symbol. Reading a testnet page believing it
   * is mainnet is the most expensive mistake this interface can invite, so the
   * chain is always named next to its mark.
   */
  networkLabel(network: string): string {
    switch (network) {
      case 'mainnet':
      case '': return $localize`:@@master-page.network-mainnet:Mainnet`;
      case 'testnet': return $localize`:@@master-page.network-testnet3:Testnet3`;
      case 'testnet4': return $localize`:@@master-page.network-testnet4:Testnet4`;
      case 'signet': return $localize`:@@master-page.network-signet:Signet`;
      case 'regtest': return $localize`:@@master-page.network-regtest:Regtest`;
      case 'liquid': return $localize`:@@master-page.network-liquid:Liquid`;
      case 'liquidtestnet': return $localize`:@@master-page.network-liquidtestnet:Liquid Testnet`;
      default: return network;
    }
  }

  ngAfterViewInit(): void {
    this.revealActiveDestination();
  }

  /**
   * Scroll the current destination into the bottom bar's visible run.
   *
   * Below the breakpoint the bar is a horizontal scroller, because six or more
   * destinations cannot be full-size targets and all on screen at 320 pixels
   * at once. Everything that follows from that choice is handled in CSS: the
   * scroll shadows say which side has more, and the targets keep their size.
   * What CSS cannot do is put the scroller at the right starting offset.
   *
   * Without this, arriving on Charts from a link showed a bar scrolled to its
   * left end with Dashboard highlighted-looking and Charts off the right edge,
   * so the bar disagreed with the page about where the visitor was. It runs
   * after every navigation and once on first paint.
   *
   * The bar's own `scrollLeft` is moved, rather than calling `scrollIntoView`
   * on the destination. `scrollIntoView` adjusts every scrollable ancestor it
   * can find, including the document, so a navigation could have moved the
   * reading position of the page as a side effect of tidying the bar. Writing
   * one offset on one element cannot do anything but what it says.
   *
   * A destination already fully inside the bar is left alone, so the common
   * case moves nothing at all.
   */
  private revealActiveDestination(): void {
    // There is no scroller and no animation frame on the server.
    if (!this.stateService.isBrowser) {
      return;
    }
    const list = this.navList?.nativeElement;
    if (!list || typeof list.scrollWidth !== 'number') {
      return;
    }
    // After the router has swapped the active class on, not before it. The
    // scroller test is inside the frame too: before layout settles the bar can
    // measure as fitting, and a phone on its side then kept Charts off the edge.
    requestAnimationFrame(() => {
      // Nothing to reveal when the bar is not a scroller, which is every width
      // at and above the breakpoint.
      if (list.scrollWidth <= list.clientWidth) {
        return;
      }
      // A destination folded into More is hidden; reveal the visible one.
      const active = Array.from(list.querySelectorAll<HTMLElement>('.nav-item.active'))
        .find(el => el.getClientRects().length > 0);
      if (!active) {
        return;
      }
      const item = active.getBoundingClientRect();
      const bar = list.getBoundingClientRect();
      // A margin so the revealed destination does not sit flush against the
      // edge looking like the last one, when it is only the last one visible.
      const margin = 24;
      if (item.left < bar.left) {
        list.scrollLeft -= (bar.left - item.left) + margin;
      } else if (item.right > bar.right) {
        list.scrollLeft += (item.right - bar.right) + margin;
      }
    });
  }

  collapse(): void {
    this.navCollapsed = !this.navCollapsed;
  }

  isSmallScreen(): boolean {
    return window.innerWidth <= 767.98;
  }

  onResize(): void {
    this.isMobile = this.isSmallScreen();
    this.revealActiveDestination();
  }

  brandClick(e): void {
    this.stateService.resetScroll$.next(true);
  }

  refreshAuth(): void {
    this.user = this.storageService.getAuth()?.user ?? null;
  }

  chainName(chain: ExplorerChain): string {
    switch (chain) {
      case 'bitcoin': return 'Bitcoin';
      case 'dogecoin': return 'Dogecoin';
      case 'zcash': return 'Zcash';
    }
  }

  chainTicker(chain: ExplorerChain): string {
    switch (chain) {
      case 'bitcoin': return 'BTC';
      case 'dogecoin': return 'DOGE';
      case 'zcash': return 'ZEC';
    }
  }

  chainCapability(capabilities: ChainCapabilityEnvelope[], chain: ExplorerChain): ChainCapabilityEnvelope | undefined {
    const network = this.resolvedNetwork(chain);
    return network === null ? undefined : capabilities.find((capability) => capability.chain === chain && capability.network === network);
  }

  chainState(capability: ChainCapabilityEnvelope | undefined): string {
    if (!capability) {
      return 'Checking…';
    }
    return nodeHealthLabel(capability);
  }

  /** Colour of the status dot: green synced, amber syncing, red down, grey unknown. */
  chainStateTone(capability: ChainCapabilityEnvelope | undefined): 'ok' | 'warn' | 'down' | 'unknown' {
    switch (this.chainState(capability)) {
      case 'Synced': return 'ok';
      case 'Syncing': return 'warn';
      case 'Node unavailable': return 'down';
      default: return 'unknown';
    }
  }

  chainNetwork(chain: ExplorerChain): string {
    const network = this.resolvedNetwork(chain);
    return network === null ? $localize`:@@master-page.network-setting-invalid:Network setting invalid` : this.networkLabel(network);
  }

  /**
   * Bitcoin follows the selector; every other chain reads its configured
   * network, or null when that configuration is invalid and nothing is read.
   */
  private resolvedNetwork(chain: ExplorerChain): string | null {
    const resolved = resolveChainNetwork(chain, (this.stateService.network || 'mainnet') as ExplorerNetwork, this.stateService.env);
    return resolved.available ? resolved.network : null;
  }

  chainDetail(capability: ChainCapabilityEnvelope | undefined): string {
    const tip = formatExactInteger(readHealth(capability)?.node.heightAtomic ?? null);
    return (tip ? 'Block ' + tip.display + ' · ' : '') + healthServiceSummary(capability);
  }

  chainRoute(
    kind: 'dashboard' | 'mining' | 'mempool' | 'protocols' | 'graphs' | 'docs'
  ): string {
    const route = explorerSectionRoute(this.activeChain, kind);
    const network = this.stateService.network;
    return this.activeChain === 'bitcoin' && ['signet', 'testnet', 'testnet4', 'regtest'].includes(network)
      ? '/' + network + (route === '/' ? '' : route)
      : route;
  }

  switchChain(chain: ExplorerChain): void {
    if (chain === this.activeChain) {return;}
    const sourceChain = this.activeChain;
    const target = explorerSwitchTarget(this.router.url, chain);
    this.universeLocal.setSelectedChain(chain);
    if (target.droppedObject) {
      void this.router.navigate([target.path], { queryParams: { switchedFrom: sourceChain } });
      return;
    }
    void this.router.navigateByUrl(target.path);
  }

  ngOnDestroy(): void {
    if (this.enterpriseInfo$) {
      this.enterpriseInfo$.unsubscribe();
    }
    if (this.routeInfo$) {
      this.routeInfo$.unsubscribe();
    }
    if (this.themeSub) {
      this.themeSub.unsubscribe();
    }
  }

}
