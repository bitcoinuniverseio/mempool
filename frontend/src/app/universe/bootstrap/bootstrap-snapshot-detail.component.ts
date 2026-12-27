import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest } from 'rxjs';
import { sourceOff } from '@app/universe/page-state/source-off';
import { SNAPSHOT_STYLES, SnapshotHeadComponent, SnapshotOffComponent, gigabytes, snapshotSays } from './snapshot-look';
import { BootstrapApiService, AssumeUtxoSnapshot } from './bootstrap.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-bootstrap-snapshot-detail',
  standalone: true,
  imports: [CommonModule, PageStateComponent, SnapshotHeadComponent, SnapshotOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-snapshot-head [heading]="title(snapshot?.height)"></app-snapshot-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-snapshot-off *ngIf="off"></app-snapshot-off>
      <section *ngIf="!loading && snapshot as s" class="panel">
        <p class="big" [class.good]="s.status === 'pinned_core'" [class.bad]="s.status === 'invalid'">{{ says(s.status) }}</p>
        <div class="pair"><div><b>{{ size(s.file_size_bytes) }}</b><ng-container i18n="@@mempool.snap-one.to-download">to download</ng-container></div><div><b>{{ s.coins_count === null ? txt.notKnown : s.coins_count >= 1000000 ? (s.coins_count / 1000000 | number:'1.0-0') + ' million' : (s.coins_count | number) }}</b><ng-container i18n="@@mempool.snap-one.coins-inside">coins inside</ng-container></div></div>
        <ng-container *ngIf="s.status !== 'invalid'">
          <a *ngIf="link(s.download_url) as url" class="btn btn-primary" [href]="url" rel="noopener noreferrer" i18n="@@mempool.snap-one.download">Download</a>
          <p *ngIf="!link(s.download_url)" class="quiet" i18n="@@mempool.snap-one.there-is-no-download-here">There is no download here.</p>
          <div class="field"><b i18n="@@mempool.snap-one.then-load-it-in-bitcoin-core">Then load it in Bitcoin Core</b><code tabindex="0">{{ command }}</code></div>
          <button type="button" class="btn btn-outline-primary" (click)="copy(command)">{{ copied ? txt.copied : txt.copy }}</button>
          <p class="quiet" i18n="@@mempool.snap-one.bitcoin-core-checks-it-again-when">Bitcoin Core checks it again when it loads it.</p>
        </ng-container>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.snap-one.file-fingerprint">File fingerprint</dt><dd>{{ s.sha256_checksum }}</dd><dt i18n="@@mempool.snap-one.what-bitcoin-core-expects">What Bitcoin Core expects</dt><dd>{{ s.base_utxo_hash ?? txt.notKnownForThisVersion }}</dd><dt i18n="@@mempool.supply.coins">Coins</dt><dd>{{ s.coins_count === null ? txt.notKnown : (s.coins_count | number) }}</dd><dt i18n="@@mempool.supply.hash">Block hash</dt><dd>{{ s.block_hash }}</dd><dt i18n="@@mempool.snap-one.bitcoin-core-version">Bitcoin Core version</dt><dd>{{ s.release_version }}</dd><dt i18n="@@mempool.snap-one.made-by">Made by</dt><dd>{{ s.producer_id }}</dd></dl><a class="btn btn-outline-primary" [href]="manifestUrl" target="_blank" rel="noopener"><ng-container i18n="@@mempool.snap-one.signed-list">Signed list</ng-container><span class="visually-hidden" i18n="@@mempool.snapshot.opens-a-new-tab"> (opens a new tab)</span></a></details>
      </section>
    </div>
  `,
  styles: [SNAPSHOT_STYLES, `
    code { background: var(--u-surface-inset); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; font-size: 0.95rem; overflow-wrap: anywhere; padding: 16px; }
    details .btn { margin-bottom: 8px; }
  `],
})
export class BootstrapSnapshotDetailComponent implements OnInit, OnDestroy {
  title(height?: number): string { return height === undefined || height === null ? $localize`:@@mempool.snap-one.any:A snapshot` : $localize`:@@mempool.snap-one.at:Snapshot at block ${height.toLocaleString('en-US')}:n:`; }
  /** Words the page switches between. */
  readonly txt = {
    notKnown: $localize`:@@mempool.stuck.not-known:Not known`,
    copied: $localize`:@@mempool.snap-one.copied:Copied ✓`,
    copy: $localize`:@@mempool.common.copy:Copy`,
    notKnownForThisVersion: $localize`:@@mempool.snap-one.not-known-for-this-version:Not known for this version`,
  };
  readonly says = snapshotSays;
  readonly size = gigabytes;
  copied = false;
  get command(): string { return `bitcoin-cli -chain=${this.bootstrapNetwork} loadtxoutset "/path/to/utxo-${this.snapshot?.height}.dat"`; }
  /** Only a real web link may become a link. */
  link(url: unknown): string | null { return typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url) ? url : null; }
  async copy(text: string): Promise<void> {
    try { await navigator.clipboard.writeText(text); this.copied = true; } catch { this.copied = false; }
    this.cdr.markForCheck();
  }
  get bootstrapNetwork(): string {const n=this.bootstrapApi.network;return n==='mainnet'?'main':n==='testnet'?'test':n==='testnet4'?'testnet4':n;}
  get manifestUrl(): string {return this.snapshot ? this.bootstrapApi.snapshotManifestUrl(this.snapshot.snapshot_id) : '';}
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  snapshot: AssumeUtxoSnapshot | null = null;
  private sub?: Subscription;
  private request?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = combineLatest([this.bootstrapApi.networkChanged$,this.route.paramMap]).subscribe(() => {
      this.request?.unsubscribe();this.snapshot=null;this.copied=false;this.error=null;this.off=false;this.loading=true;this.cdr.markForCheck();
      const reference = this.route.snapshot.paramMap.get('heightOrHash') || '';
      this.request = this.bootstrapApi.getSnapshotByHeightOrHash$(reference).subscribe({
        next: data => {if (!(data && (data as any).network === this.bootstrapApi.network && (String(data.height) === reference || data.block_hash === reference))) {this.error=$localize`:@@mempool.common.off:Not available right now.`;} else {this.snapshot=data;}this.loading=false;this.cdr.markForCheck();},
        error: err => {this.off=sourceOff(err);this.error=$localize`:@@mempool.common.off:Not available right now.`;this.loading=false;this.cdr.markForCheck();}
      });
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.request?.unsubscribe();
  }
}
