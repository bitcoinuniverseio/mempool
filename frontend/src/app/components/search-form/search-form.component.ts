import { searchTypingHint } from './search-hint';
import { LiveSnapshot, liveAnswerFor } from './live-answer';
import { abspMatch } from '@app/universe/absp/absp-search';
import { Component, OnInit, ChangeDetectionStrategy, EventEmitter, Output, ViewChild, HostListener, ElementRef, Input } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { EventType, NavigationStart, Router } from '@angular/router';
import { AssetsService } from '@app/services/assets.service';
import { Env, StateService } from '@app/services/state.service';
import { Observable, of, Subject, zip, BehaviorSubject, combineLatest } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap, catchError, map, startWith,  tap } from 'rxjs/operators';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ApiService } from '@app/services/api.service';
import { SearchResultsComponent } from '@components/search-form/search-results/search-results.component';
import { Network, findOtherNetworks, getRegex, getTargetUrl, needBaseModuleChange } from '@app/shared/regex.utils';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import {
  UniverseIdentifier,
  classifyUniverseQuery,
  detectChainAddressHint,
  identifierKindLabel,
  matchExplorerIntent,
} from '@app/universe/universe-identifier';
import { ExplorerChain, ExplorerProtocolDefinition, UniverseSearchResponse } from '@app/universe/universe.types';
import { shownProtocolName } from '@app/universe/protocol-names';
import { chainProtocolMatches, protocolRoute } from '@components/search-form/chain-protocols';
import { isKeyMaterial, mayBecomeKeyMaterial } from '@app/shared/secret-detection';

/** Said in the box itself, because nothing is sent and no page opens. */
const KEY_NOTICE = $localize`:@@universe.search.key-notice:This looks like a private key or a recovery phrase. It was not sent. Never enter it on a website.`;

@Component({
  selector: 'app-search-form',
  templateUrl: './search-form.component.html',
  styleUrls: ['./search-form.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchFormComponent implements OnInit {
  @Input() hamburgerOpen = false;
  @Input() activeChain: ExplorerChain = 'bitcoin';
  searchAllChains = false;
  private readonly searchAllChains$ = new BehaviorSubject<boolean>(false);
  env: Env;
  network = '';
  assets: object = {};
  pools: object[] = [];
  isSearching = false;
  isTypeaheading$ = new BehaviorSubject<boolean>(false);
  typeAhead$: Observable<any>;
  searchForm: UntypedFormGroup;
  dropdownHidden = true;
  searchFeedback$ = new BehaviorSubject<string>('');
  isFocused = false;
  isCompactViewport = typeof window !== 'undefined' ? window.innerWidth < 1024 : false;

  @HostListener('window:resize')
  onWindowResize(): void {
    if (typeof window !== 'undefined') {
      this.isCompactViewport = window.innerWidth < 1024;
    }
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !this.dropdownHidden) {
      this.dropdownHidden = true;
      this.searchFeedback$.next('');
      return;
    }
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (this.searchInput?.nativeElement) {
      event.preventDefault();
      this.dropdownHidden = false;
      this.searchInput.nativeElement.focus();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event) {
    // A control inside the dropdown (an Ask chip) can re-render the results and
    // leave the page before this runs; a detached target was clicked inside.
    if (event.target instanceof Node && !event.target.isConnected) {
      return;
    }
    if (this.elementRef.nativeElement.contains(event.target)) {
      this.dropdownHidden = false;
    } else {
      this.dropdownHidden = true;
    }
  }

  get placeholderText(): string {
    if (this.activeChain !== 'bitcoin') {
      const chainLabel = this.activeChain.charAt(0).toUpperCase() + this.activeChain.slice(1);
      return $localize`:@@mempool.search.chain:Search ${chainLabel}:chain:`;
    }
    return this.isCompactViewport
      ? $localize`:@@mempool.search.short:Search tx, block, address`
      : $localize`:@@mempool.search.long:Search transaction, block, address or asset`;
  }

  regexAddress = getRegex('address', 'mainnet'); // Default to mainnet
  regexBlockhash = getRegex('blockhash', 'mainnet');
  regexTransaction = getRegex('transaction');
  regexBlockheight = getRegex('blockheight');
  regexDate = getRegex('date');
  regexUnixTimestamp = getRegex('timestamp');

  focus$ = new Subject<string>();
  click$ = new Subject<string>();

  /**
   * The protocol registry, used to offer protocol names as search results.
   * It is fetched once and cached; a failure just means protocol-name matching
   * stays off, and every other kind of search keeps working.
   */
  private universeProtocols: ExplorerProtocolDefinition[] = [];
  readonly universeKindLabel = identifierKindLabel;

  @Output() searchTriggered = new EventEmitter();
  @ViewChild('searchResults') searchResults: SearchResultsComponent;
  @HostListener('keydown', ['$event']) keydown($event): void {
    this.handleKeyDown($event);
  }

  @ViewChild('searchInput') searchInput: ElementRef;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private router: Router,
    private assetsService: AssetsService,
    private stateService: StateService,
    private electrsApiService: ElectrsApiService,
    private apiService: ApiService,
    private relativeUrlPipe: RelativeUrlPipe,
    private elementRef: ElementRef,
    private universeApiService: UniverseApiService,
    private universeLocalService: UniverseLocalService,
  ) {
  }

  /** The live numbers instant answers read from; filled as the page's feeds arrive. */
  private live: LiveSnapshot = {
    fastestFee: null, hourFee: null, economyFee: null,
    tipHeight: null, tipPool: null, tipTime: null,
    waiting: null, difficultyChange: null, difficultyBlocksLeft: null,
  };

  ngOnInit(): void {
    this.env = this.stateService.env;
    this.stateService.recommendedFees$.subscribe((fees) => {
      if (!fees) {return;}
      this.live.fastestFee = fees.fastestFee ?? null;
      this.live.hourFee = fees.hourFee ?? null;
      this.live.economyFee = fees.economyFee ?? null;
    });
    this.stateService.blocks$.subscribe((blocks) => {
      const tip = blocks?.[0];
      if (!tip) {return;}
      this.live.tipHeight = tip.height;
      this.live.tipPool = tip.extras?.pool?.name ?? null;
      this.live.tipTime = tip.timestamp ?? null;
    });
    this.stateService.mempoolInfo$.subscribe((info) => {
      this.live.waiting = typeof info?.size === 'number' ? info.size : null;
    });
    this.stateService.difficultyAdjustment$.subscribe((da) => {
      this.live.difficultyChange = typeof da?.difficultyChange === 'number' ? da.difficultyChange : null;
      this.live.difficultyBlocksLeft = typeof da?.remainingBlocks === 'number' ? da.remainingBlocks : null;
    });
    this.stateService.networkChanged$.subscribe((network) => {
      this.network = network;
      // TODO: Eventually change network type here from string to enum of consts
      this.regexAddress = getRegex('address', network as any || 'mainnet');
      this.regexBlockhash = getRegex('blockhash', network as any || 'mainnet');
    });

    this.router.events.subscribe((e: NavigationStart) => { // Reset search focus when changing page
      if (this.searchInput && e.type === EventType.NavigationStart) {
        this.searchInput.nativeElement.blur();
      }
    });

    this.stateService.searchFocus$.subscribe(() => {
      if (!this.searchInput) { // Try again a bit later once the view is properly initialized
        setTimeout(() => this.searchInput.nativeElement.focus(), 100);
      } else if (this.searchInput) {
        this.searchInput.nativeElement.focus();
      }
    });

    this.searchForm = this.formBuilder.group({
      searchText: ['', Validators.required],
    });

    if (this.stateService.isBrowser) {
      this.universeApiService.getProtocols$()
        .pipe(catchError(() => of({ protocols: [] as ExplorerProtocolDefinition[] } as any)))
        .subscribe((response) => {
          this.universeProtocols = response?.protocols || [];
        });
    }

    if (this.network === 'liquid' || this.network === 'liquidtestnet') {
      this.assetsService.getAssetsMinimalJson$
        .subscribe((assets) => {
          this.assets = assets;
        });
    }

    const searchText$ = this.searchForm.get('searchText').valueChanges
    .pipe(
      map((text) => {
        return text.trim();
      }),
      tap((text) => {
        this.searchFeedback$.next('');
        this.stateService.searchText$.next(text);
      }),
      distinctUntilChanged(),
    );

    const searchResults$ = combineLatest([searchText$, this.searchAllChains$]).pipe(
      debounceTime(200),
      switchMap(([text, allChains]) => {
        if (!text.length || mayBecomeKeyMaterial(text)) {
          return of([
            [],
            { nodes: [], channels: [] },
            this.pools
          ]);
        }
        this.isTypeaheading$.next(true);
        if (this.activeChain !== 'bitcoin' || allChains) {
          return this.universeApiService.search$(text, this.activeChain, allChains).pipe(
            map((response) => [[], { nodes: [], channels: [] }, [], response]),
            catchError(() => of([[], { nodes: [], channels: [] }, [], null])),
          );
        }
        if (!this.stateService.networkSupportsLightning()) {
          return zip(
            this.electrsApiService.getAddressesByPrefix$(text).pipe(catchError(() => of([]))),
            [{ nodes: [], channels: [] }],
            this.getMiningPools()
          );
        }
        return zip(
          this.electrsApiService.getAddressesByPrefix$(text).pipe(catchError(() => of([]))),
          this.apiService.lightningSearch$(text).pipe(catchError(() => of({
            nodes: [],
            channels: [],
          }))),
          this.getMiningPools()
        );
      }),
      map((result: any[]) => {
        return result;
      }),
      tap(() => {
        this.isTypeaheading$.next(false);
      })
    );

    this.typeAhead$ = combineLatest(
      [
        searchText$.pipe(startWith('')),
        searchResults$.pipe(
        startWith([
          [],
          {
            nodes: [],
            channels: [],
          },
          this.pools
        ])),
        this.searchFeedback$,
      ]
      ).pipe(
        map((latestData) => {
          this.pools = latestData[1][2] || [];
          let searchText = latestData[0];
          const feedbackMessage = latestData[2] || (isKeyMaterial(searchText) ? KEY_NOTICE : '');

          if (!searchText.length) {
            return {
              searchText: '',
              hashQuickMatch: false,
              blockHeight: false,
              txId: false,
              address: false,
              otherNetworks: [],
              addresses: [],
              nodes: [],
              channels: [],
              liquidAsset: [],
              pools: [],
              universe: [],
              universeVerified: false,
              universeRecent: this.recentEntries(),
              universeExamples: this.quickExamples(),
              askReady: this.activeChain === 'bitcoin' && !this.network,
              universeFailures: [],
              universeNotice: '',
              feedbackMessage: '',
              universeHint: '',
            };
          }

          const result = latestData[1];
          const addressPrefixSearchResults = result[0];
          const lightningResults = result[1];
          const alternateChain = this.activeChain !== 'bitcoin';
          const remoteUniverse = alternateChain || this.searchAllChains;
          const chainHint = detectChainAddressHint(searchText);

          // Do not show date and timestamp results for liquid
          const isNetworkBitcoin = this.network === '' || this.network === 'testnet' || this.network === 'testnet4' || this.network === 'signet';

          const matchesBlockHeight = !alternateChain && this.regexBlockheight.test(searchText) && (this.stateService.latestBlockHeight < 0 || parseInt(searchText, 10) <= this.stateService.latestBlockHeight);
          const matchesDateTime = !alternateChain && this.regexDate.test(searchText) && new Date(searchText).toString() !== 'Invalid Date' && new Date(searchText).getTime() <= Date.now() && isNetworkBitcoin;
          const matchesUnixTimestamp = !alternateChain && this.regexUnixTimestamp.test(searchText) && parseInt(searchText) <= Math.floor(Date.now() / 1000) && isNetworkBitcoin;
          const matchesTxId = !alternateChain && this.regexTransaction.test(searchText) && !this.regexBlockhash.test(searchText);
          const matchesBlockHash = !alternateChain && this.regexBlockhash.test(searchText);
          const matchesAddress = !alternateChain && !matchesTxId && this.regexAddress.test(searchText);
          const publicKey = matchesAddress && searchText.startsWith('0');
          const otherNetworks = findOtherNetworks(searchText, this.network as any || 'mainnet', this.env);
          const liquidAsset = this.assets ? (this.assets[searchText] || []) : [];
          const pools = this.pools.filter(pool => pool['name'].toLowerCase().includes(searchText.toLowerCase())).slice(0, 10);

          if (matchesDateTime && searchText.indexOf('/') !== -1) {
            searchText = searchText.replace(/\//g, '-');
          }

          if (publicKey) {
            otherNetworks.length = 0;
          }

          const remoteItems = remoteUniverse
            ? this.remoteUniverseMatches(result[3] as UniverseSearchResponse | null)
            : [];
          const localItems = this.localUniverseCandidates(searchText, chainHint);
          const mergedUniverse = remoteUniverse
            ? this.mergeCandidates(remoteItems, localItems)
            : localItems;
          const universeVerified = remoteItems.length > 0;
          const zcashNotice = chainHint?.notice
            || (remoteUniverse && result[3] ? (result[3] as UniverseSearchResponse).privacy.zcash : '');

          // A question the live numbers answer is a match; it needs no "No match yet" hint.
          const liveAnswer = alternateChain ? null : liveAnswerFor(searchText, this.live);
          return {
            searchText: searchText,
            hashQuickMatch: +(matchesBlockHeight || matchesBlockHash || matchesTxId || matchesAddress || matchesUnixTimestamp || matchesDateTime),
            blockHeight: matchesBlockHeight,
            dateTime: matchesDateTime,
            unixTimestamp: matchesUnixTimestamp,
            txId: matchesTxId,
            blockHash: matchesBlockHash,
            address: matchesAddress,
            publicKey: publicKey,
            addresses: matchesAddress && addressPrefixSearchResults.length === 1 && searchText === addressPrefixSearchResults[0] ? [] : addressPrefixSearchResults, // If there is only one address and it matches the search text, don't show it in the dropdown
            otherNetworks: remoteUniverse ? [] : otherNetworks,
            nodes: lightningResults.nodes,
            channels: lightningResults.channels,
            liquidAsset: liquidAsset,
            pools: pools,
            universe: mergedUniverse,
            universeVerified,
            universeRecent: [],
            universeExamples: [],
            liveAnswer,
            universeFailures: remoteUniverse
              ? this.remoteUniverseFailures(result[3] as UniverseSearchResponse | null)
              : [],
            universeNotice: zcashNotice,
            feedbackMessage,
            universeHint: searchTypingHint(searchText, this.stateService.latestBlockHeight,
              !!(matchesBlockHeight || matchesBlockHash || matchesTxId || matchesAddress || matchesUnixTimestamp || matchesDateTime)
              || addressPrefixSearchResults.length > 0 || pools.length > 0 || lightningResults.nodes.length > 0
              || lightningResults.channels.length > 0 || liquidAsset.length > 0 || (!remoteUniverse && otherNetworks.length > 0)
              || mergedUniverse.length > 0 || !!feedbackMessage || !!zcashNotice || !!liveAnswer),
          };
        })
      );
  }

  handleKeyDown($event): void {
    this.searchResults.handleKeyDown($event);
  }

  /**
   * Universe identifier candidates for the current query.
   *
   * Classification is local: the query is never sent anywhere to work out what
   * it is. Only identifier classes whose pages exist are offered, so a result
   * in the list always leads somewhere real.
   */
  private universeMatches(searchText: string): any[] {
    if (this.env.BASE_MODULE !== 'mempool' || this.network) {
      // The protocol overlay serves Bitcoin mainnet only.
      return [];
    }
    return classifyUniverseQuery(searchText, this.universeProtocols)
      .slice(0, 6)
      .map((identifier: UniverseIdentifier) => ({
        universeRoute: identifier.kind === 'protocol' ? protocolRoute(identifier.value, this.universeProtocols) : identifier.route,
        kind: identifier.kind,
        exactProtocol: identifier.kind === 'protocol' && identifier.rank === 1,
        kindLabel: identifierKindLabel(identifier.kind),
        label: this.universeLabel(identifier),
        verified: false,
      }));
  }

  private localUniverseCandidates(searchText: string, chainHint: ReturnType<typeof detectChainAddressHint>): any[] {
    const out: any[] = [];
    if (chainHint?.route) {
      out.push({
        universeRoute: chainHint.route,
        kind: chainHint.kind,
        kindLabel: chainHint.kind === 'dogecoin-address' ? 'Dogecoin address' : 'Zcash address',
        label: chainHint.value,
        verified: false,
      });
    }
    if (this.activeChain === 'bitcoin' || this.searchAllChains) {
      out.push(...this.universeMatches(searchText));
    } else {
      out.push(...chainProtocolMatches(searchText, this.activeChain, this.universeProtocols));
      const absp = abspMatch(searchText);
      if (absp) {
        out.push({ universeRoute: absp.route, kind: absp.kind, kindLabel: identifierKindLabel(absp.kind), label: absp.value, verified: false });
      }
    }
    for (const intent of matchExplorerIntent(searchText)) {
      out.push({
        universeRoute: intent.route,
        kind: intent.kind,
        kindLabel: identifierKindLabel(intent.kind),
        label: intent.value,
        verified: false,
      });
    }
    return this.mergeCandidates(out, []);
  }

  private mergeCandidates(primary: any[], secondary: any[]): any[] {
    const seen = new Set<string>();
    const merged: any[] = [];
    for (const item of [...primary, ...secondary]) {
      const key = Array.isArray(item.universeRoute) ? item.universeRoute.join('/') : String(item.label);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push(item);
      if (merged.length >= 8) {
        break;
      }
    }
    return merged;
  }

  private quickExamples(): any[] {
    if (this.activeChain === 'dogecoin') {
      return [
        { universeRoute: ['/dogecoin'], kind: 'intent', kindLabel: 'Dogecoin', label: 'Dogecoin overview' },
        { universeRoute: ['/dogecoin/protocols'], kind: 'protocol', kindLabel: 'Protocols', label: 'Dogecoin protocols' },
      ];
    }
    if (this.activeChain === 'zcash') {
      return [
        { universeRoute: ['/zcash'], kind: 'intent', kindLabel: 'Zcash', label: 'Zcash overview' },
        { universeRoute: ['/zcash/protocols'], kind: 'protocol', kindLabel: 'Protocols', label: 'Zcash protocols' },
      ];
    }
    return [
      { universeRoute: ['/block', '0'], kind: 'block', kindLabel: 'Block', label: 'Genesis block' },
      { universeRoute: ['/tx', '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'], kind: 'transaction', kindLabel: 'Transaction', label: 'The first transaction' },
      { universeRoute: ['/inscription', '0'], kind: 'inscription-number', kindLabel: 'Inscription', label: 'Inscription #0' },
      { universeRoute: ['/rune', 'UNCOMMONGOODS'], kind: 'rune-name', kindLabel: 'Rune', label: 'UNCOMMON•GOODS' },
    ];
  }

  private universeLabel(identifier: UniverseIdentifier): string {
    if (identifier.kind !== 'protocol') {
      return identifier.value;
    }
    const protocol = this.universeProtocols.find((entry) => entry.id === identifier.value);
    return protocol?.displayName || identifier.value;
  }

  /** Recently viewed items, offered when the box is empty. Read from this browser only. */
  private recentEntries(): any[] {
    return this.universeLocalService.recentSnapshot()
      .filter((entry) => this.searchAllChains || entry.chain === this.activeChain)
      .slice(0, 5).map((entry) => ({
      universeRoute: [entry.path],
      kind: entry.kind,
      kindLabel: `${entry.chain} ${entry.kind}`,
      label: entry.label,
    }));
  }

  private remoteUniverseMatches(response: UniverseSearchResponse | null): any[] {
    if (!response) {return [];}
    return response.groups.flatMap((group) => group.results.map((entry) => ({
      universeRoute: [entry.path],
      kind: entry.kind,
      kindLabel: `${entry.chain} ${entry.kind}`,
      label: entry.kind === 'protocol' ? shownProtocolName(entry.reference, entry.label) : entry.label,
    })));
  }

  private remoteUniverseFailures(response: UniverseSearchResponse | null): string[] {
    if (!response) {return ['Search service unavailable'];}
    return response.failures.map(
      (failure) => `${failure.chain} search ${failure.code}`,
    );
  }

  private navigateUniverse(route: string[]): void {
    this.router.navigate(route);
    this.searchTriggered.emit();
    this.searchForm.setValue({ searchText: '' });
    this.isSearching = false;
  }

  setSearchAllChains(enabled: boolean): void {
    this.searchAllChains = enabled;
    this.searchAllChains$.next(enabled);
  }

  /**
   * Whether there is anything to clear.
   *
   * Read from the control rather than mirrored into a field of its own, so a
   * value arriving from anywhere other than a keystroke, such as the reset
   * after a successful search, cannot leave the button showing over an empty
   * field.
   */
  get hasSearchText(): boolean {
    return Boolean(this.searchForm?.get('searchText')?.value);
  }

  /**
   * Empty the field and hand focus back to it.
   *
   * Replacing a 64-character identifier on a phone otherwise means selecting
   * all of one by dragging inside a single-line field, which is a gesture with
   * no keyboard equivalent and a poor success rate with a thumb. Focus returns
   * to the field because clearing is almost always the first half of typing or
   * pasting something else, and losing the keyboard in between would make it
   * two actions instead of one.
   */
  clearSearch(): void {
    this.searchForm.setValue({ searchText: '' });
    this.searchInput?.nativeElement?.focus();
  }

  itemSelected(): void {
    setTimeout(() => this.search());
  }

  /** Types a ready question into the box so its live answer shows at once. */
  askQuestion(question: string): void {
    this.searchForm.get('searchText').setValue(question);
    this.searchInput?.nativeElement?.focus();
  }

  selectedResult(result: any): void {
    if (result && typeof result === 'object' && result.universeRoute) {
      this.navigateUniverse(result.universeRoute);
      return;
    }
    if (typeof result === 'string') {
      this.search(result);
    } else if (typeof result === 'number' && (this.stateService.latestBlockHeight < 0 || result <= this.stateService.latestBlockHeight)) {
      this.navigate('/block/', result.toString());
    } else if (result.alias) {
      this.navigate('/lightning/node/', result.public_key);
    } else if (result.short_id) {
      this.navigate('/lightning/channel/', result.id);
    } else if (result.network) {
      if (result.isNetworkAvailable) {
        this.navigate('/address/', result.address, undefined, result.network);
      } else {
        this.searchForm.setValue({
          searchText: '',
        });
        this.isSearching = false;
      }
    } else if (result.slug) {
      this.navigate('/mining/pool/', result.slug);
    }
  }

  search(result?: string): void {
    const searchText = result || this.searchForm.value.searchText.trim();
    if (searchText) {
      if (isKeyMaterial(searchText)) {
        this.dropdownHidden = false;
        this.isSearching = false;
        this.searchFeedback$.next(KEY_NOTICE);
        return;
      }
      this.isSearching = true;
      this.dropdownHidden = false;
      this.searchFeedback$.next('');

      const answer = this.activeChain === 'bitcoin' ? liveAnswerFor(searchText, this.live) : null;
      if (answer) {
        this.navigateUniverse([...answer.route]);
        return;
      }

      // DBTC and 0x references mean the same on every chain's page.
      const absp = abspMatch(searchText);
      if (absp?.rank === 0) {
        this.navigateUniverse([...absp.route]);
        return;
      }

      const chainHint = detectChainAddressHint(searchText);
      if (chainHint?.kind === 'zcash-shielded') {
        this.searchFeedback$.next(chainHint.notice || 'This Zcash address is private.');
        this.isSearching = false;
        return;
      }
      if (chainHint?.route && (this.activeChain !== 'bitcoin' || this.searchAllChains || chainHint.kind === 'zcash-transparent' || chainHint.kind === 'dogecoin-address')) {
        this.navigateUniverse([...chainHint.route]);
        return;
      }

      if ((this.activeChain !== 'bitcoin' || this.searchAllChains) && !mayBecomeKeyMaterial(searchText)) {
        this.universeApiService.search$(searchText, this.activeChain, this.searchAllChains)
          .pipe(catchError(() => of(null)))
          .subscribe((response) => {
            const first = this.remoteUniverseMatches(response)[0];
            if (first) {
              this.navigateUniverse(first.universeRoute);
              return;
            }
            const localFallback = this.localUniverseCandidates(searchText, chainHint)[0];
            if (localFallback) {
              this.navigateUniverse(localFallback.universeRoute);
              return;
            }
            if (this.activeChain === 'bitcoin' && this.searchAllChains) {
              if (!this.regexTransaction.test(searchText) && this.regexAddress.test(searchText)) {
                this.navigate('/address/', searchText);
                return;
              }
              if (this.regexBlockhash.test(searchText)) {
                this.navigate('/block/', searchText);
                return;
              }
              if (this.regexBlockheight.test(searchText) && (this.stateService.latestBlockHeight < 0 || parseInt(searchText, 10) <= this.stateService.latestBlockHeight)) {
                this.navigate('/block/', searchText);
                return;
              }
              if (this.regexTransaction.test(searchText)) {
                const matches = this.regexTransaction.exec(searchText);
                if (matches) {
                  this.navigate('/tx/', matches[0]);
                  return;
                }
              }
            }
            const chainLabel = this.activeChain.charAt(0).toUpperCase() + this.activeChain.slice(1);
            if (!response || response.failures?.length) {
              this.searchFeedback$.next(`${chainLabel} search backend is currently unavailable for "${searchText}".`);
            } else {
              this.searchFeedback$.next(`No matching transaction, block, address, or asset found for "${searchText}".`);
            }
            this.isSearching = false;
          });
        return;
      }

      // Universe identifiers that no base Bitcoin pattern can match are
      // resolved first, so submitting an outpoint or a rune name from the
      // keyboard lands on the right page without a round trip. A protocol leads
      // only by its full name; the start of one could also be a rune.
      const universe = this.universeMatches(searchText);
      const exact = universe.find((candidate) => candidate.kind !== 'protocol' || candidate.exactProtocol);
      if (exact) {
        this.navigateUniverse(exact.universeRoute);
        return;
      }

      if (/^(?:[xyzXYZ]pub|[tuvTUV]pub)[1-9A-HJ-NP-Za-km-z]{80,120}$/.test(searchText)) {
        this.isSearching = false;
        this.router.navigate([this.relativeUrlPipe.transform('/portfolio/new')], {
          queryParams: { import: 'watch-only' },
        });
        return;
      }

      if (!this.regexTransaction.test(searchText) && this.regexAddress.test(searchText)) {
        this.navigate('/address/', searchText);
      } else if (this.regexBlockhash.test(searchText)) {
        this.navigate('/block/', searchText);
      } else if (this.regexBlockheight.test(searchText)) {
        // The block page also says when a block that is not there yet is expected.
        this.navigate('/block/', searchText);
      } else if (this.regexTransaction.test(searchText)) {
        const matches = this.regexTransaction.exec(searchText);
        if (this.network === 'liquid' || this.network === 'liquidtestnet') {
          if (this.assets[matches[0]]) {
            this.navigate('/assets/asset/', matches[0]);
          }
          this.electrsApiService.getAsset$(matches[0])
            .subscribe(
              () => { this.navigate('/assets/asset/', matches[0]); },
              () => {
                this.electrsApiService.getBlock$(matches[0])
                  .subscribe(
                    (block) => { this.navigate('/block/', matches[0], { state: { data: { block } } }); },
                    () => { this.navigate('/tx/', matches[0]); });
              }
            );
        } else {
          this.navigate('/tx/', matches[0]);
        }
      } else if (this.regexDate.test(searchText) || this.regexUnixTimestamp.test(searchText)) {
        let timestamp: number;
        this.regexDate.test(searchText) ? timestamp = Math.floor(new Date(searchText).getTime() / 1000) : timestamp = searchText;
        // Check if timestamp is too far in the future or before the genesis block
        if (timestamp > Math.floor(Date.now() / 1000)) {
          this.searchFeedback$.next('Timestamp is in the future.');
          this.isSearching = false;
          return;
        }
        this.apiService.getBlockDataFromTimestamp$(timestamp).subscribe(
          (data) => { this.navigate('/block/', data.hash); },
          (error) => {
            console.log(error);
            this.searchFeedback$.next('Could not resolve a block for that timestamp.');
            this.isSearching = false;
          }
        );
      } else {
        const intent = matchExplorerIntent(searchText)[0];
        if (intent) {
          this.navigateUniverse([...intent.route]);
          return;
        }
        if (universe.length) {
          // Nothing else fits, so the button opens what the list shows first.
          this.navigateUniverse(universe[0].universeRoute);
          return;
        }
        this.searchFeedback$.next(`Nothing found for "${searchText}". Try a transaction ID, block number, address or asset name.`);
        this.isSearching = false;
      }
    }
  }


  navigate(url: string, searchText: string, extras?: any, swapNetwork?: string) {
    if (needBaseModuleChange(this.env.BASE_MODULE as 'liquid' | 'mempool', swapNetwork as Network)) {
      window.location.href = getTargetUrl(swapNetwork as Network, searchText, this.env);
    } else {
      this.router.navigate([this.relativeUrlPipe.transform(url, swapNetwork), searchText], extras);
      this.searchTriggered.emit();
      this.searchForm.setValue({
        searchText: '',
      });
      this.isSearching = false;
    }
  }

  getMiningPools(): Observable<any> {
    return this.pools.length ? of(this.pools) : combineLatest([
      this.apiService.listPools$(undefined),
      this.apiService.listPools$('1y')
    ]).pipe(
      map(([poolsResponse, activePoolsResponse]) => {
        const activePoolSlugs = new Set(activePoolsResponse.body.pools.map(pool => pool.slug));

        return poolsResponse.body.map(pool => ({
          name: pool.name,
          slug: pool.slug,
          active: activePoolSlugs.has(pool.slug)
        }))
          // Sort: active pools first, then alphabetically
          .sort((a, b) => {
            if (a.active && !b.active) {return -1;}
            if (!a.active && b.active) {return 1;}
            return a.slug < b.slug ? -1 : 1;
          });

      }),
      catchError(() => of([]))
    );
  }
}
