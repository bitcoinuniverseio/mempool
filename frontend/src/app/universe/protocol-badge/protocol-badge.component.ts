import { Component, ChangeDetectionStrategy, Input } from '@angular/core';
import { ExplorerProtocolDefinition } from '@app/universe/universe.types';

/**
 * Official protocol marks (the same artwork the Universe app shows), each on a
 * fixed tile so a white mark never vanishes on the light theme or a dark one on
 * the dark theme. Artwork comes from the Universe core logo set; keys are
 * registry ids. Protocols without an authoritative mark show a monogram.
 */
export const PROTOCOL_LOGOS: Readonly<Record<string, { readonly src: string; readonly tile: 'light' | 'dark' }>> = {
  ordinals: { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark' },
  rare_sats: { src: '/resources/universe/protocols/rare-sats.svg', tile: 'dark' },
  names: { src: '/resources/universe/protocols/names.jpg', tile: 'dark' },
  bitmap: { src: '/resources/universe/protocols/bitmap.png', tile: 'dark' },
  unat: { src: '/resources/universe/protocols/unat.png', tile: 'dark' },
  runes: { src: '/resources/universe/protocols/runes.png', tile: 'dark' },
  alkanes: { src: '/resources/universe/protocols/alkanes.png', tile: 'dark' },
  mezcal: { src: '/resources/universe/protocols/mezcal.svg', tile: 'light' },
  stamps: { src: '/resources/universe/protocols/stamps.jpg', tile: 'light' },
  src20: { src: '/resources/universe/protocols/src20.png', tile: 'dark' },
  src101: { src: '/resources/universe/protocols/src101.svg', tile: 'light' },
  patina: { src: '/resources/universe/protocols/patina.svg', tile: 'dark' },
  witness_circles: { src: '/resources/universe/protocols/witness-circles.svg', tile: 'dark' },
  tandem: { src: '/resources/universe/protocols/tandem.svg', tile: 'dark' },
  anima: { src: '/resources/universe/protocols/anima.svg', tile: 'dark' },
  atomicals_nft: { src: '/resources/universe/protocols/atomicals.jpg', tile: 'dark' },
  realms: { src: '/resources/universe/protocols/atomicals.jpg', tile: 'dark' },
  subrealms: { src: '/resources/universe/protocols/atomicals.jpg', tile: 'dark' },
  arc20: { src: '/resources/universe/protocols/atomicals.jpg', tile: 'dark' },
  atomicals: { src: '/resources/universe/protocols/atomicals.jpg', tile: 'dark' },
  op_return: { src: '/resources/universe/protocols/op20.svg', tile: 'dark' },
  op_names: { src: '/resources/universe/protocols/op-names.svg', tile: 'light' },
  op_inscriptions: { src: '/resources/universe/protocols/op-inscriptions.svg', tile: 'light' },
  op_drop: { src: '/resources/universe/protocols/op-drop.svg', tile: 'light' },
  drops: { src: '/resources/universe/protocols/drops.svg', tile: 'light' },
  brc20: { src: '/resources/universe/protocols/brc20.png', tile: 'light' },
  tap: { src: '/resources/universe/protocols/tap.png', tile: 'dark' },
  dmt: { src: '/resources/universe/protocols/tap.png', tile: 'dark' },
  dust20: { src: '/resources/universe/protocols/dust20.svg', tile: 'light' },
  block20: { src: '/resources/universe/protocols/block20.svg', tile: 'light' },
  cat20: { src: '/resources/universe/protocols/cat20.svg', tile: 'light' },
  ordex: { src: '/resources/universe/protocols/ordex.png', tile: 'dark' },
  chainbloom: { src: '/resources/universe/protocols/chainbloom.svg', tile: 'dark' },
  doginals: { src: '/resources/universe/protocols/doginals.svg', tile: 'dark' },
  drc20: { src: '/resources/universe/protocols/drc20.svg', tile: 'dark' },
  tap_doge: { src: '/resources/universe/protocols/tap-doge.svg', tile: 'dark' },
  zerdinals: { src: '/resources/universe/protocols/zerdinals.svg', tile: 'dark' },
  zrunes: { src: '/resources/universe/protocols/zrunes.svg', tile: 'light' },
  zrc20: { src: '/resources/universe/protocols/zrc20.svg', tile: 'dark' },
};

/** Logo for a registry id, tolerant of `rare-sats` / `rare_sats` / `protocol-rare-sats`. */
export function protocolLogo(id: string | null | undefined): { readonly src: string; readonly tile: 'light' | 'dark' } | null {
  const key = (id || '').toLowerCase().replace(/^protocol-/, '').replace(/-/g, '_');
  return PROTOCOL_LOGOS[key] ?? null;
}

@Component({
  selector: 'app-protocol-badge',
  templateUrl: './protocol-badge.component.html',
  styleUrls: ['./protocol-badge.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolBadgeComponent {
  @Input() protocol: ExplorerProtocolDefinition;

  get logo(): { readonly src: string; readonly tile: 'light' | 'dark' } | null {
    return protocolLogo(this.protocol?.id);
  }

  get tokenClass(): string {
    const token = this.protocol?.visualToken || this.protocol?.id || 'unknown';
    const sanitized = token.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return 'protocol-' + (sanitized || 'unknown');
  }
}
