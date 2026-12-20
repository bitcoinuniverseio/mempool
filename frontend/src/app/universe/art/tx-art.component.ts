import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostBinding, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of, switchMap } from 'rxjs';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { NamedMint, OnchainArtService, TxArt, TxInscription, artContentUrl } from './onchain-art.service';

const PROTOCOL_NAMES: Readonly<Record<string, string>> = {
  brc20: 'BRC-20', tap: 'TAP', bitmap: 'Bitmap', names: 'Name',
};

/**
 * What a transaction carries, decoded from its own witness and outputs:
 * the artwork it inscribes, token operations and its runestone.
 */
@Component({
  selector: 'app-tx-art',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './tx-art.component.html',
  styleUrls: ['./tx-art.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TxArtComponent implements OnChanges, OnDestroy {
  @Input() txid: string | null = null;
  /** Lets the page lay the art out beside the summary only when there is some. */
  @HostBinding('class.has-art') get hasArt(): boolean { return !!this.art; }
  /** Changes when the transaction confirms or is replaced. */
  @Input() revision: string | null = null;

  art: TxArt | null = null;
  mint: NamedMint | null = null;
  failed = new Set<string>();
  private frames = new Map<string, SafeResourceUrl>();
  private sub?: Subscription;
  private readKey = '';

  constructor(private service: OnchainArtService, private cd: ChangeDetectorRef, private sanitizer: DomSanitizer) {}

  ngOnChanges(): void {
    const key = `${this.txid}|${this.revision}`;
    if (key === this.readKey) {return;}
    this.readKey = key;
    this.sub?.unsubscribe();
    this.art = null;
    this.mint = null;
    this.failed.clear();
    if (!this.txid || !this.service.available) {return;}
    this.sub = this.service.tx$(this.txid).pipe(
      switchMap(art => {
        this.art = art && (art.inscriptions.length || art.rune) ? art : null;
        this.cd.markForCheck();
        const id = art?.rune?.mint;
        return id ? this.service.namedMints$([{ id, count: 1 }]) : of([] as NamedMint[]);
      }),
    ).subscribe(rows => {
      this.mint = rows[0] || null;
      this.cd.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  /** Pieces worth a preview (artwork, media, text without a protocol). */
  get pieces(): TxInscription[] {
    return (this.art?.inscriptions || []).filter(i => !i.protocol && !this.failed.has(i.id)).slice(0, 12);
  }

  /** Token operations and labels read from small text bodies. */
  get operations(): TxInscription[] {
    return (this.art?.inscriptions || []).filter(i => !!i.protocol).slice(0, 12);
  }

  get extra(): number {
    return Math.max(0, (this.art?.inscriptions.length || 0) - 12);
  }

  src(id: string): string {
    return artContentUrl(id);
  }

  frame(id: string): SafeResourceUrl {
    let url = this.frames.get(id);
    if (!url) {
      // The art route answers with a sandboxing Content-Security-Policy and the
      // frame is sandboxed too: inscribed pages never run with this origin.
      url = this.sanitizer.bypassSecurityTrustResourceUrl(artContentUrl(id));
      this.frames.set(id, url);
    }
    return url;
  }

  logo(protocol: string | undefined): { readonly src: string; readonly tile: 'light' | 'dark' } {
    return protocolLogo(protocol) || protocolLogo('ordinals') || { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark' };
  }

  protocolName(protocol: string | undefined): string {
    return PROTOCOL_NAMES[protocol || ''] || 'Text';
  }

  isImage(i: TxInscription): boolean {
    return i.kind === 'image' || i.kind === 'delegate';
  }

  pixel(i: TxInscription): boolean {
    return i.kind === 'image' && i.size <= 2048;
  }

  onError(id: string): void {
    this.failed.add(id);
    this.cd.markForCheck();
  }

  size(bytes: number): string {
    if (bytes >= 1_000_000) {return (bytes / 1_000_000).toFixed(1) + ' MB';}
    if (bytes >= 1000) {return Math.round(bytes / 1000) + ' kB';}
    return bytes + ' B';
  }

  trackId(_: number, i: TxInscription): string {
    return i.id;
  }
}
