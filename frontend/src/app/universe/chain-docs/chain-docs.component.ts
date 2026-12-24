import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Observable, map, tap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import {
  ChainProfile,
  chainProfile,
} from '@app/universe/multichain-explorer/multichain-view';
import {
  DocsEndpoint,
  DocsSection,
  docsEndpointsFor,
  docsSectionsFor,
  resolveDocsSection,
} from '@app/universe/chain-docs/chain-docs-content';
import { ExplorerChain, ExplorerNetwork } from '@app/universe/universe.types';
import { resolveChainNetwork } from '@app/universe/chain-network';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface GuidePlace {
  readonly path: readonly string[];
  readonly title: string;
  readonly text: string;
  /** One stroke path on a 24 by 24 grid. */
  readonly icon: string;
}

const PLACES: readonly GuidePlace[] = [
  {
    path: [],
    title: $localize`:@@universe.docs.place-live:Live chain`,
    text: $localize`:@@universe.docs.place-live-text:Blocks and fees as they happen`,
    icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  },
  {
    path: ['mempool'],
    title: $localize`:@@universe.docs.place-waiting:Waiting payments`,
    text: $localize`:@@universe.docs.place-waiting-text:What the next blocks may hold`,
    icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  },
  {
    path: ['mining'],
    title: $localize`:@@universe.docs.place-mining:Mining`,
    text: $localize`:@@universe.docs.place-mining-text:Who finds the blocks`,
    icon: 'M4 9c4-5 12-5 16 0M12 6v15',
  },
  {
    path: ['graphs'],
    title: $localize`:@@universe.docs.place-charts:Charts`,
    text: $localize`:@@universe.docs.place-charts-text:Fees, blocks and mining over time`,
    icon: 'M4 4v16h16M8 15l4-5 3 3 5-7',
  },
  {
    path: ['protocols'],
    title: $localize`:@@universe.docs.place-protocols:Tokens and collectibles`,
    text: $localize`:@@universe.docs.place-protocols-text:Everything built on the chain`,
    icon: 'M4 4h7v7H4zM13 13h7v7h-7zM16.5 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM4 20l3.5-7 3.5 7z',
  },
];

/**
 * The chain docs page: a short guide on one page. The route segment
 * names a section and scrolls to it.
 */
@Component({
  selector: 'app-chain-docs',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  templateUrl: './chain-docs.component.html',
  styleUrls: ['./chain-docs.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainDocsComponent implements OnInit {
  readonly chain: Exclude<ExplorerChain, 'bitcoin'>;
  readonly profile: ChainProfile;
  /** The network this deployment reads the chain from; the examples below name it. */
  readonly network: ExplorerNetwork | 'unavailable';
  readonly sections: readonly DocsSection[];
  readonly places = PLACES;
  readonly endpoints: readonly (DocsEndpoint & { shown: string; href: string })[];

  /** The section the URL names, or null on the plain /docs route. */
  activeSection$: Observable<string | null>;

  constructor(
    router: Router,
    private readonly route: ActivatedRoute,
    private readonly seo: SeoService,
    state: StateService
  ) {
    this.chain =
      router.url.split(/[?#]/, 1)[0].split('/').filter(Boolean)[0] === 'dogecoin'
        ? 'dogecoin'
        : 'zcash';
    this.profile = chainProfile(this.chain);
    // The docs name the configured network in their examples; an invalid
    // setting is named as such rather than documented as mainnet.
    const resolved = resolveChainNetwork(this.chain, 'mainnet', state.env);
    this.network = resolved.network ?? 'unavailable';
    this.sections = docsSectionsFor(this.chain);
    this.endpoints = docsEndpointsFor(this.chain).map((endpoint) => {
      const shown = `/api/v1/${this.chain}/${endpoint.path}`;
      const joiner = shown.includes('?') ? '&' : '?';
      return { ...endpoint, shown, href: `${shown}${joiner}network=${this.network}` };
    });
  }

  ngOnInit(): void {
    this.seo.setTitle(
      $localize`:@@universe.docs.title:${this.profile.name}:CHAIN: guide`
    );
    this.seo.setDescription(
      $localize`:@@universe.docs.meta:How ${this.profile.name}:CHAIN: payments, fees and mining work, plus the free API.`
    );
    this.activeSection$ = this.route.paramMap.pipe(
      map((params) => resolveDocsSection(this.chain, params.get('section'))),
      tap((section) => {
        if (section) {
          this.scrollTo(section);
        }
      })
    );
  }

  trackByPath(_index: number, entry: { readonly path: string | readonly string[] }): string {
    return String(entry.path);
  }

  trackById(_index: number, section: DocsSection): string {
    return section.id;
  }

  /**
   * Scroll to the section the route names. Deferred a tick so the first
   * render has painted the anchors, and skipped entirely outside a browser.
   */
  private scrollTo(id: string): void {
    if (typeof document === 'undefined') {
      return;
    }
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    });
  }
}
