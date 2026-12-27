import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { FibreObservation } from './block-propagation.models';
import { RelayPageComponent, howLong } from './relay-page';
import { watchPropagation } from './propagation-load';

@Component({
  selector: 'app-block-propagation-fibre', standalone: true,
  imports: [CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="Fast relay" i18n-heading="@@mempool.relay-fast.fast-relay" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="fibre">
        <p *ngIf="!fibre.length" class="none" i18n="@@mempool.speed.no-blocks-yet">No blocks yet.</p>
        <ul><li *ngFor="let f of fibre"><div class="card">
          <b i18n="@@mempool.snapshot.block-n">Block {{ f.height | number }}</b>
          <span class="lane"><span i18n="@@mempool.relay-fast.fast-relay">Fast relay</span><span>{{ time(f.fibre_delivery_time_ms) }}</span><i [style.--w.%]="share(f, f.fibre_delivery_time_ms)"></i></span>
          <span class="lane soft"><span i18n="@@mempool.relay-fast.normal">Normal</span><span>{{ time(f.bip152_delivery_time_ms) }}</span><i [style.--w.%]="share(f, f.bip152_delivery_time_ms)"></i></span>
          <span class="state" [class.good]="f.time_saved_ms > 0">{{ f.time_saved_ms > 0 ? faster(time(f.time_saved_ms)) : f.time_saved_ms < 0 ? slower(time(-f.time_saved_ms)) : say.sameSpeed }}</span>
          <span *ngIf="f.chunk_loss_pct > 0">{{ lost(f.chunk_loss_pct, f.fec_recovery_succeeded) }}</span>
        </div></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationFibreComponent implements OnInit, OnDestroy {
  faster(by: string): string { return $localize`:@@mempool.relay-fast.faster:${by}:by: faster`; }
  slower(by: string): string { return $localize`:@@mempool.relay-fast.slower:${by}:by: slower`; }
  lost(percent: number, repaired: boolean): string {
    const n = +percent.toFixed(1);
    return repaired ? $localize`:@@mempool.relay-fast.lost-fixed:${n}:n:% lost on the way, repaired` : $localize`:@@mempool.relay-fast.lost:${n}:n:% lost on the way, not repaired`;
  }
  /** Words the page switches between. */
  readonly say = {
    sameSpeed: $localize`:@@mempool.relay-fast.same-speed:Same speed`,
  };
  fibre: FibreObservation[] | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  readonly time = howLong;
  share(f: FibreObservation, ms: number): number { return ms / Math.max(1, f.fibre_delivery_time_ms, f.bip152_delivery_time_ms) * 100; }
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getFibre$(), state => {
      this.fibre = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
