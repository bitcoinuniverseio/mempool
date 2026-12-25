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
    <app-relay-page heading="Fast relay" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="fibre">
        <p *ngIf="!fibre.length" class="none">No blocks yet.</p>
        <ul><li *ngFor="let f of fibre"><div class="card">
          <b>Block {{ f.height | number }}</b>
          <span class="lane"><span>Fast relay</span><span>{{ time(f.fibre_delivery_time_ms) }}</span><i [style.--w.%]="share(f, f.fibre_delivery_time_ms)"></i></span>
          <span class="lane soft"><span>Normal</span><span>{{ time(f.bip152_delivery_time_ms) }}</span><i [style.--w.%]="share(f, f.bip152_delivery_time_ms)"></i></span>
          <span class="state" [class.good]="f.time_saved_ms > 0">{{ f.time_saved_ms > 0 ? time(f.time_saved_ms) + ' faster' : f.time_saved_ms < 0 ? time(-f.time_saved_ms) + ' slower' : 'Same speed' }}</span>
          <span *ngIf="f.chunk_loss_pct > 0">{{ f.chunk_loss_pct | number:'1.0-1' }}% lost on the way, {{ f.fec_recovery_succeeded ? 'repaired' : 'not repaired' }}</span>
        </div></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationFibreComponent implements OnInit, OnDestroy {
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
