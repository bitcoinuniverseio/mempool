import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import { ChainShowcaseComponent } from './chain-showcase.component';
import { ChainShowcase, ShowcaseChain, ShowcaseCollection, ShowcaseToken } from './chain-showcase.service';

export type GalleryKind = 'art' | 'tokens' | 'runes' | 'soon';

const GALLERIES: Record<ShowcaseChain, Readonly<Record<string, GalleryKind>>> = {
  zcash: { zerdinals: 'art', zrunes: 'runes' },
  dogecoin: { doginals: 'art', drc20: 'tokens', 'doge-tap': 'soon', dunes: 'soon' },
};

/** The protocols whose page is pictures and prices rather than an index table. */
export function galleryKind(chain: string, protocol: string): GalleryKind | null {
  const found = chain === 'zcash' || chain === 'dogecoin' ? GALLERIES[chain] : null;
  return found && Object.prototype.hasOwnProperty.call(found, protocol) ? found[protocol] : null;
}

/**
 * One Zcash or Dogecoin protocol as a reader wants to see it: its collections
 * and art, or its tokens. Same reading and same cards as the network home.
 */
@Component({
  selector: 'app-chain-protocol-gallery',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent],
  templateUrl: './chain-protocol-gallery.component.html',
  styleUrls: [
    '../hub/universe-showcase.component.scss',
    './chain-showcase.component.scss',
    './chain-protocol-gallery.component.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainProtocolGalleryComponent extends ChainShowcaseComponent {
  readonly newTab = $localize`:@@mempool.show.new-tab: (opens a new tab)`;
  @Input({ required: true }) protocol!: string;

  get kind(): GalleryKind | null { return galleryKind(this.chain, this.protocol); }

  get protocolName(): string {
    return this.look.protocols.find(p => p.id === this.protocol)?.name ?? '';
  }

  rows(data: ChainShowcase): ShowcaseToken[] {
    return this.kind === 'runes' ? data.runes : data.tokens;
  }

  /** The whole protocol's count when it is known to be larger than the page. */
  total(data: ChainShowcase): number | null {
    const total = this.kind === 'runes' ? data.stats.runes : data.stats.tokens;
    return total && total > this.rows(data).length ? total : null;
  }

  /** This page is the Zcash collection list, so its cards lead to the project's own site. */
  collectionHref(c: ShowcaseCollection): string | null {
    return this.chain === 'zcash' ? c.website : super.collectionHref(c);
  }
}
