import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';

// Example runestone: OP_RETURN OP_13, one edict of 10000 units of rune
// 840000:1 to output 1 (Body tag, then LEB128 840000, 1, 10000, 1).
const SAMPLE_PAYLOAD = '6a5d0800c0a23301904e01';

@Component({
  selector: 'app-protocol-explorer',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header">
        <div class="title-row">
          <h1>Protocols</h1>
        </div>
        <p class="subtitle">
          Decode Runes, Ordinals and other on-chain data.
        </p>
      </header>

      <div *ngIf="loadError" class="text-muted mb-4" role="alert">
        {{ loadError }}
      </div>

      <!-- Protocol Decoder -->
      <section class="card mb-4">
        <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <h4 class="mb-0">Decoder <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h4>
          <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSamplePayload()">
            Try an example
          </button>
        </div>
        <div class="card-body">
          <div class="mb-3">
            <label class="form-label small text-muted" for="decodeInput">Script or witness (hex)</label>
            <input
              id="decodeInput"
              type="text"
              class="form-control font-monospace text-break"
              [(ngModel)]="decodeInput"
              placeholder="Paste hex"
            />
          </div>
          <div class="d-flex gap-2 align-items-center">
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="decoding || !decodeInput.trim()"
              (click)="decodePayload()"
            >
              {{ decoding ? 'Decoding…' : 'Decode' }}
            </button>
            <button
              *ngIf="decodeInput"
              type="button"
              class="btn btn-sm btn-outline-secondary"
              (click)="resetDecode()"
            >
              Clear
            </button>
          </div>

          <div *ngIf="decodeError" class="text-muted mt-3 mb-0" role="alert">
            {{ decodeError }}
          </div>

          <div *ngIf="!decoded && !decodedResults.length && !decoding && !decodeError" class="mt-3 p-3 rounded bg-dark-subtle text-muted small">
            Paste hex or try an example.
          </div>

          <div *ngIf="decoded && !decodedResults.length && !decoding && !decodeError" class="mt-3 p-3 rounded bg-dark-subtle small">
            No known protocol found.
          </div>

          <div *ngIf="decodedResults.length > 0" class="mt-4">
            <h6 class="text-uppercase small text-muted">Results <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h6>
            <div *ngFor="let dec of decodedResults" class="p-3 rounded bg-dark-subtle mb-2">
              <div class="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-2">
                <strong>{{ dec.protocol_name }}</strong>
                <span>
                  <span class="badge" [ngClass]="statusClass(dec.status)">{{ dec.status }}</span>
                  <span class="badge badge-secondary ms-1">{{ dec.operation_type }}</span>
                  <span class="badge badge-secondary ms-1" title="how much the bytes establish">{{ dec.decoding_level }}</span>
                </span>
              </div>
              <ul *ngIf="dec.issues?.length" class="small mb-2 ps-3 text-warning">
                <li *ngFor="let issue of dec.issues">{{ issue }}</li>
              </ul>
              <pre class="mb-0 font-monospace small bg-black p-2 rounded text-break">{{ dec.parameters | json }}</pre>
            </div>
          </div>
        </div>
      </section>

      <!-- Protocol Adapters Catalog -->
      <section class="card mb-4" *ngIf="protocols.length > 0">
        <div class="card-header">
          <h4 class="mb-0">Supported protocols</h4>
        </div>
        <div class="table-responsive" tabindex="0" role="region" aria-label="Supported protocols, scroll horizontally" i18n-aria-label>
          <table class="table table-hover mb-0">
            <thead>
              <tr>
                <th>Protocol</th>
                <th>Category</th>
                <th>Since</th>
                <th>Spec</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let p of protocols">
                <td class="fw-bold">{{ p.name }}</td>
                <td><span class="badge badge-secondary text-uppercase">{{ p.category }}</span></td>
                <td>Block {{ p.block_height_introduced | number }}</td>
                <td>
                  <a [href]="p.specification_url" target="_blank" rel="noopener" class="small text-break">
                    {{ p.specification_url }}
                  </a>
                </td>
                <td>
                  <span class="badge" [ngClass]="p.active ? 'badge-success' : 'badge-secondary'">
                    {{ p.active ? 'Active' : 'Inactive' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .intelligence-page { padding-top: 2rem; padding-bottom: 4rem; }
    .page-header { margin-bottom: 2rem; }
    .title-row { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .badge {
      display: inline-block; padding: 0.35em 0.65em; font-size: 0.75em;
      font-weight: 700; line-height: 1; text-align: center; white-space: nowrap;
      vertical-align: baseline; border-radius: 0.25rem;
    }
    .badge-primary { background-color: var(--primary, #0d6efd); color: #fff; }
    .badge-secondary { background-color: var(--secondary, #6c757d); color: #fff; }
    .badge-success { background-color: var(--success, #198754); color: #fff; }
    .badge-warning { background-color: var(--warning, #ffc107); color: #212529; }
    .badge-danger { background-color: var(--danger, #dc3545); color: #fff; }
  `],
})
export class ProtocolExplorerComponent implements OnInit, OnDestroy {
  protocols: any[] = [];
  decodeInput = '';
  decodedResults: any[] = [];
  /** True once a decode request completed, so an empty result is shown as such. */
  decoded = false;
  decoding = false;
  decodeError: string | null = null;
  loading = false;
  loadError: string | null = null;

  private subs: Subscription[] = [];
  private decodeSubscription?: Subscription;
  private decodeVersion = 0;
  private destroyed = false;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loading = true;
    this.subs.push(
      this.api.getProtocolAdapters$().subscribe({
        next: (res) => {
          this.protocols = res?.protocols || [];
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadError = 'Not available right now.';
          this.loading = false;
          this.cdr.markForCheck();
        },
      })
    );
  }

  get isSample(): boolean { return (this.decodeInput || '').trim() === SAMPLE_PAYLOAD; }

  loadSamplePayload(): void {
    if (this.destroyed || this.decoding) return;
    this.decodeInput = SAMPLE_PAYLOAD;
    this.decodePayload();
  }

  statusClass(status: string): string {
    if (status === 'decoded') { return 'badge-success'; }
    if (status === 'incomplete') { return 'badge-warning'; }
    return 'badge-danger';
  }

  resetDecode(): void {
    ++this.decodeVersion;
    this.decodeSubscription?.unsubscribe();
    this.decodeSubscription = undefined;
    this.decoding = false;
    this.decodeInput = '';
    this.decodedResults = [];
    this.decoded = false;
    this.decodeError = null;
    this.cdr.markForCheck();
  }

  decodePayload(): void {
    if (this.destroyed || this.decoding || !this.decodeInput.trim()) return;
    const input = this.decodeInput.trim();
    const version = ++this.decodeVersion;
    this.decoding = true;
    this.decodeError = null;
    this.cdr.markForCheck();

    this.decodeSubscription = this.api.decodeProtocolPayload$(input).subscribe({
        next: (res) => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodedResults = res?.decoded || [];
          this.decoded = true;
          this.decoding = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.destroyed || version !== this.decodeVersion) return;
          this.decodeError = 'Not available right now.';
          this.decoding = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    ++this.decodeVersion;
    this.decodeSubscription?.unsubscribe();
    for (const sub of this.subs) {
      sub.unsubscribe();
    }
  }
}
