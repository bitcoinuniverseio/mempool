import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription, timer, of } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { sourceOff } from '@app/universe/page-state/source-off';
import { SNAPSHOT_STYLES, SnapshotHeadComponent, SnapshotOffComponent, phaseSays } from './snapshot-look';
import {
  BootstrapApiService,
  NodeChainstateObservation,
} from './bootstrap.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-bootstrap-chainstates',
  standalone: true,
  imports: [CommonModule, PageStateComponent, SnapshotHeadComponent, SnapshotOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-snapshot-head heading="How far is our node?" i18n-heading="@@mempool.node-far.how-far-is-our-node"></app-snapshot-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-snapshot-off *ngIf="off" title="We do not show our node yet" i18n-title="@@mempool.node-far.we-do-not-show-our-node-yet"></app-snapshot-off>
      <p *ngIf="!loading && !error && !nodes.length" class="mid" role="status" i18n="@@mempool.node-far.no-node-yet">No node yet.</p>
      <ng-container *ngIf="!loading">
        <section *ngFor="let n of nodes" class="panel">
          <p class="big">{{ n.sync_percent | number:'1.0-1' }}%</p>
          <span class="bar" role="img" [attr.aria-label]="done(n.sync_percent)"><i [style.width.%]="n.sync_percent"></i></span>
          <h2 [class.good]="n.current_phase === 'fully_validated'" [class.bad]="n.current_phase === 'snapshot_failed'">{{ says(n.current_phase) }}</h2>
          <div class="pair"><div><b>{{ n.tip_height | number }}</b><ng-container i18n="@@mempool.node-far.newest-block">newest block</ng-container></div><div *ngIf="n.background_ibd_height !== null"><b>{{ n.background_ibd_height | number }}</b><ng-container i18n="@@mempool.node-far.old-blocks-checked">old blocks checked</ng-container></div></div>
          <p class="quiet" i18n="@@mempool.node-far.seen-n">Seen {{ n.observed_at | date:'d MMM y, HH:mm' }}</p>
        </section>
      </ng-container>
    </div>
  `,
  styles: [SNAPSHOT_STYLES],
})
export class BootstrapChainstatesComponent implements OnInit, OnDestroy {
  done(percent: number): string { const n = Math.round(percent * 10) / 10; return $localize`:@@mempool.snap-state.done:${n}:n:% done`; }
  readonly says = phaseSays;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  nodes: NodeChainstateObservation[] = [];
  private sub?: Subscription;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.bootstrapApi.networkChanged$
      .pipe(
        switchMap(() => {
          this.nodes = [];
          this.loading = true;
          this.error = null;
          this.off = false;
          this.cdr.markForCheck();
          return timer(0, 15000).pipe(
            switchMap(() =>
              this.bootstrapApi.getNodeChainstates$().pipe(
                catchError((err) => {
                  this.off = sourceOff(err);
                  this.nodes = [];
                  this.error =
                    $localize`:@@mempool.common.off:Not available right now.`;
                  return of(null);
                })
              )
            )
          );
        })
      )
      .subscribe({
        next: (data) => {
          this.nodes = data || [];
          if (data) { this.error = null; this.off = false; }
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
