import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { sourceOff } from '@app/universe/page-state/source-off';
import { SNAPSHOT_STYLES, SnapshotHeadComponent, SnapshotOffComponent, gigabytes, snapshotSays } from './snapshot-look';
import { BootstrapApiService, AssumeUtxoSnapshot } from './bootstrap.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-bootstrap-snapshots',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, SnapshotHeadComponent, SnapshotOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-snapshot-head heading="Pick a snapshot" i18n-heading="@@mempool.snap-pick.pick-a-snapshot"></app-snapshot-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-snapshot-off *ngIf="off"></app-snapshot-off>
      <p *ngIf="!loading && !error && !snapshots.length" class="mid" role="status" i18n="@@mempool.snap-pick.no-snapshot-yet">No snapshot yet.</p>
      <ul *ngIf="!loading && snapshots.length" class="cards">
        <li *ngFor="let s of snapshots"><a class="open" [routerLink]="['/node/bootstrap/snapshot' | relativeUrl, s.height]" i18n="@@mempool.snapshot.block-n">Block {{ s.height | number }}</a><span [class.good]="s.status === 'pinned_core'" [class.bad]="s.status === 'invalid'">{{ says(s.status) }}</span><span>{{ size(s.file_size_bytes) }}</span></li>
      </ul>
    </div>
  `,
  styles: [SNAPSHOT_STYLES, `
    .open { align-items: center; color: inherit; display: flex; font-size: 1.15rem; font-weight: 700; justify-content: space-between; min-height: 44px; text-decoration: none; }
    .open::before { border-radius: var(--u-radius-lg); content: ''; inset: 0; position: absolute; }
    .open::after { border: solid var(--u-brand); border-width: 2.5px 2.5px 0 0; content: ''; flex: none; height: 11px; transform: rotate(45deg); width: 11px; }
    li:hover { border-color: var(--u-brand); }
  `],
})
export class BootstrapSnapshotsComponent implements OnInit, OnDestroy {
  readonly says = snapshotSays;
  readonly size = gigabytes;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  snapshots: AssumeUtxoSnapshot[] = [];
  private sub?: Subscription;
  private request?: Subscription;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.bootstrapApi.networkChanged$.subscribe(() => {
      this.request?.unsubscribe();this.snapshots=[];this.error=null;this.off=false;this.loading=true;this.cdr.markForCheck();

      this.request = this.bootstrapApi.getSnapshots$().subscribe({
        next: data => {if (!(Array.isArray(data) && data.every(s => (s as any).network === this.bootstrapApi.network))) {this.error=$localize`:@@mempool.common.off:Not available right now.`;} else {this.snapshots=data;}this.loading=false;this.cdr.markForCheck();},
        error: err => {this.off=sourceOff(err);this.error=$localize`:@@mempool.common.off:Not available right now.`;this.loading=false;this.cdr.markForCheck();}
      });
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.request?.unsubscribe();
  }
}
