import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FileAnswer, ListedFile, NODE_SAFE_STYLES, NodeSafeHeadComponent, compareFile, readList } from './node-security-look';

const LARGEST = 1024 * 1024 * 1024;
const LARGEST_LIST = 1024 * 1024;

/** Compares a download with the list Bitcoin Core publishes. Both files stay on the device. */
@Component({
  selector: 'app-node-security-artifacts',
  standalone: true,
  imports: [CommonModule, NodeSafeHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-node-safe-head heading="Is my download real?"></app-node-safe-head>
      <section class="panel">
        <img src="/resources/universe/brands/bitcoin-core.png" alt="Bitcoin Core" width="64" height="64">
        <ol class="steps">
          <li [class.done]="file"><span class="num" aria-hidden="true">{{ file ? '✓' : '1' }}</span><div><b>Your download</b><span *ngIf="file" class="name">{{ file.name }}</span></div>
            <label class="btn" [class.btn-primary]="!file" [class.btn-outline-primary]="file">{{ file ? 'Change' : 'Choose' }}<span class="visually-hidden"> your download</span><input class="visually-hidden" type="file" (change)="pick($event, 'file')"></label></li>
          <li [class.done]="list"><span class="num" aria-hidden="true">{{ list ? '✓' : '2' }}</span><div><b>The official list</b><span class="name">{{ listName || 'SHA256SUMS' }}</span></div>
            <label class="btn" [class.btn-primary]="file && !list" [class.btn-outline-primary]="!file || list">{{ list ? 'Change' : 'Choose' }}<span class="visually-hidden"> the official list</span><input class="visually-hidden" type="file" (change)="pick($event, 'list')"></label></li>
        </ol>
        <p>No list yet? <a href="https://bitcoincore.org/en/download/" target="_blank" rel="noopener noreferrer">Get it at bitcoincore.org<span class="visually-hidden"> (opens a new tab)</span></a></p>
        <p class="quiet">Your files stay on this device.</p>
        <p *ngIf="loading" role="status">Checking…</p>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      </section>
      <div aria-live="polite">
        <section *ngIf="answer as a" class="panel" [class.stop]="a.state === 'different'" [class.fits]="a.state === 'same'">
          <svg viewBox="0 0 48 48" aria-hidden="true"><path *ngIf="a.state === 'same'" d="M10 25l10 10 19-22" /><path *ngIf="a.state === 'different'" d="M13 13l22 22M35 13L13 35" /><path *ngIf="a.state === 'missing'" d="M17 18a7 7 0 1 1 10 6c-2 1-3 2-3 5 M24 36v1" /></svg>
          <h2>{{ a.state === 'same' ? 'It is on the list' : a.state === 'different' ? 'Do not open this file' : 'Not on this list' }}</h2>
          <p>{{ a.state === 'same' ? 'Your file is exactly ' + a.name + '.' : a.state === 'different' ? 'It is not the file the list describes. Delete it and download it again.' : 'Is the list for the same version?' }}</p>
          <p *ngIf="a.state === 'same'" class="note">This is only as good as the list. Take it from bitcoincore.org yourself. We did not check who signed it.</p>
          <details><summary>Fingerprint</summary><p class="quiet hash">{{ hash }}</p></details>
        </section>
      </div>
    </div>
  `,
  styles: [NODE_SAFE_STYLES, `
    img { background: var(--u-logo-plate); border-radius: 14px; }
    .steps { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; width: 100%; }
    .steps li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; gap: 12px; grid-template-columns: 40px minmax(0, 1fr) auto; padding: 12px; text-align: left; }
    @media (max-width: 379px) { .steps li { grid-template-columns: 40px minmax(0, 1fr); } .steps .btn { grid-column: 1 / -1; } }
    .num { align-items: center; border: 2.5px solid var(--u-brand); border-radius: 50%; display: inline-flex; font-weight: 700; height: 40px; justify-content: center; width: 40px; }
    .done .num { border-color: var(--u-state-proven); color: var(--u-state-proven); }
    .name { color: var(--u-text-secondary); display: block; overflow-wrap: anywhere; }
    label.btn { cursor: pointer; padding-inline: 16px; position: relative; }
    label.btn:focus-within { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
    .panel > p > a { align-items: center; display: inline-flex; min-height: 44px; }
    .stop, .fits { border-width: 2px; }
    .stop { border-color: var(--u-state-unavailable); }
    .fits { border-color: var(--u-state-proven); }
    svg { color: var(--u-text-secondary); fill: none; height: 72px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 5; width: 72px; }
    .fits svg { color: var(--u-state-proven); }
    .stop svg, .stop h2 { color: var(--u-state-unavailable); }
    .hash { overflow-wrap: anywhere; }
  `],
})
export class NodeSecurityArtifactsComponent {
  file: File | null = null;
  list: ListedFile[] | null = null;
  listName = '';
  hash = '';
  answer: FileAnswer | null = null;
  loading = false;
  error = '';
  private turn = 0;

  constructor(@Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}

  pick(event: Event, kind: 'file' | 'list'): Promise<void> {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0];
    input.value = '';
    return chosen ? this.use(chosen, kind) : Promise.resolve();
  }

  /** Only the newest choice may answer. */
  async use(chosen: File, kind: 'file' | 'list'): Promise<void> {
    const turn = ++this.turn;
    this.answer = null;
    this.error = '';
    if (kind === 'file') { this.file = chosen; this.hash = ''; } else { this.list = null; this.listName = ''; }
    this.loading = true;
    this.cdr.markForCheck();
    try {
      if (kind === 'list') {
        const list = chosen.size <= LARGEST_LIST ? readList(await chosen.text()) : [];
        if (turn !== this.turn) { return; }
        if (!list.length) { throw new Error('This is not the list. Its name is SHA256SUMS.'); }
        this.list = list;
        this.listName = chosen.name;
      }
      if (this.file && !this.hash) {
        if (this.file.size > LARGEST) { this.file = null; throw new Error('This file is too big to check here.'); }
        const digest = await crypto.subtle.digest('SHA-256', await this.file.arrayBuffer());
        if (turn !== this.turn) { return; }
        this.hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      }
      if (this.file && this.hash && this.list) { this.answer = compareFile(this.hash, this.file.name, this.list); }
    } catch (error) {
      if (turn !== this.turn) { return; }
      this.error = error instanceof Error && /^This /.test(error.message) ? error.message : 'We could not read this file. Try again.';
    }
    this.loading = false;
    this.cdr.markForCheck();
  }
}
