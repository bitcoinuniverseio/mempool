import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { bitmapPlaceUrl } from './bitmap-place';

/**
 * The way from a mined block or transaction to its place on the block map of
 * Bitmap World. It says where something can be seen, never who owns it.
 */
@Component({
  selector: 'app-universe-bitmap-place',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bitmap-place.component.html',
  styleUrls: ['./bitmap-place.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BitmapPlaceComponent implements OnChanges, OnDestroy {
  /** Empty on Bitcoin mainnet. */
  @Input() network = '';
  @Input() height: number | null = null;
  @Input() blockHash: string | null = null;
  @Input() txid: string | null = null;

  url: string | null = null;
  private asked = '';
  private lookup?: Subscription;

  constructor(
    private electrs: ElectrsApiService,
    private changeDetector: ChangeDetectorRef,
  ) {}

  ngOnChanges(): void {
    const key = [this.network, this.height, this.blockHash, this.txid].join('|');
    if (key === this.asked) {return;}
    this.asked = key;
    this.lookup?.unsubscribe();
    // The block opens at once. The exact transaction follows when its position is known.
    this.url = bitmapPlaceUrl(this.network, this.height);
    const { txid } = this;
    if (!this.url || !txid) {return;}
    this.lookup = this.electrs.getMerkleProof$(txid).subscribe({
      next: (proof) => {
        this.url = bitmapPlaceUrl(this.network, this.height, txid, proof);
        this.changeDetector.markForCheck();
      },
      error: () => undefined,
    });
  }

  ngOnDestroy(): void {
    this.lookup?.unsubscribe();
  }
}
