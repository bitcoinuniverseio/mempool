import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, HostBinding, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of, switchMap } from 'rxjs';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { txLeadOf } from '@app/universe/tx-explainer/tx-explainer.component';
import { NamedMint, OnchainArtService, TxArt, TxInscription, artContentUrl, shortRuneName } from './onchain-art.service';
import { cropToSubject } from './art-crop';

const PROTOCOL_NAMES: Readonly<Record<string, string>> = {
  brc20: 'BRC-20', tap: 'TAP', bitmap: 'Bitmap', names: 'Name',
};

const KIND_LABELS: Readonly<Record<string, string>> = {
  image: 'Image', delegate: 'Image', html: 'Web page', text: 'Text', json: 'Data', audio: 'Audio', video: 'Video',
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
  @HostBinding('class.has-art') get hasArt(): boolean { return this.pieces.length > 0; }
  /** Two or more pieces make a gallery under the summary instead of a narrow side column. */
  @HostBinding('class.gallery') get gallery(): boolean { return this.pieces.length > 1; }
  /** Nothing to add when the summary already leads with the one operation this carries. */
  @HostBinding('class.empty') get onlyLead(): boolean {
    return !!this.art && !this.pieces.length && this.extra === 0 && (this.operations.length + (this.art.rune ? 1 : 0)) <= 1
      && txLeadOf(this.art) !== null;
  }
  /** Changes when the transaction confirms or is replaced. Null while its status is not known. */
  @Input() revision: string | null = null;
  /** The decoded art, or null while reading or when there is none. */
  @Output() loaded = new EventEmitter<TxArt | null>();

  art: TxArt | null = null;
  mint: NamedMint | null = null;
  failed = new Set<string>();
  crops = new Map<string, string>();
  private frames = new Map<string, SafeResourceUrl>();
  private sub?: Subscription;
  private readKey = '';
  private readTxid: string | null = null;
  private readRevision: string | null = null;
  private answered = false;

  constructor(private service: OnchainArtService, private cd: ChangeDetectorRef, private sanitizer: DomSanitizer) {}

  ngOnChanges(): void {
    const key = `${this.txid}|${this.revision}`;
    if (key === this.readKey) {return;}
    const [txid, revision] = [this.readTxid, this.readRevision];
    this.readKey = key;
    this.readTxid = this.txid;
    this.readRevision = this.revision;
    if (txid === this.txid) {
      // The status only became known: what was read, or is being read, already belongs to it.
      if (revision === null && (this.answered || this.sub?.closed === false)) {return;}
      // Same transaction: what is on screen stays until the new answer is here.
    } else {
      const hadArt = !!this.art;
      this.art = null;
      this.answered = false;
      this.mint = null;
      this.failed.clear();
      this.crops.clear();
      // Deferred: the page reads this in the same check that ran ngOnChanges.
      if (hadArt) {void Promise.resolve().then(() => this.loaded.emit(null));}
    }
    this.sub?.unsubscribe();
    if (!this.txid || !this.service.available) {return;}
    this.sub = this.service.tx$(this.txid).pipe(
      switchMap(art => {
        // No answer says nothing new about this transaction.
        if (art) {
          this.answered = true;
          this.art = art.inscriptions.length || art.rune ? art : null;
        }
        this.loaded.emit(this.art);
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

  short(name: string | null | undefined): string {
    return name ? shortRuneName(name) : '';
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

  /** A plain word for what a piece is, never a MIME type. */
  kindLabel(i: TxInscription): string {
    return KIND_LABELS[i.kind] || 'File';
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

  /** Trait layers are zoomed to their subject so the tile is not an empty square. */
  onLoad(id: string, event: Event): void {
    if (this.crops.has(id)) { return; }
    const crop = cropToSubject(event.target as HTMLImageElement | null);
    if (crop?.kind === 'crop') {
      this.crops.set(id, crop.url);
      this.cd.markForCheck();
    }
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
