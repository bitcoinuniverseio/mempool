import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { MAX_VPACK_BYTES, MAX_VPACK_ENVELOPE_BYTES, openVpack, sealVpack, validateBackupPackage } from './ark-backup-crypto';
import { ARK_STYLES, ArkHeadComponent, saveFile } from './ark-look';

@Component({
  selector: 'app-ark-backups',
  standalone: true,
  imports: [CommonModule, FormsModule, ArkHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Back up my Ark coins" i18n-heading="@@mempool.ark.back-ark"></app-ark-head>
      <section class="panel">
        <div class="modes" role="group" aria-label="What to do" i18n-aria-label="@@mempool.ark.what-to-do"><button type="button" class="btn" [class.btn-primary]="mode === 'lock'" [class.btn-outline-primary]="mode !== 'lock'" [attr.aria-pressed]="mode === 'lock'" [disabled]="!!busy" (click)="choose('lock')" i18n="@@mempool.ark.do-lock">Lock a backup</button><button type="button" class="btn" [class.btn-primary]="mode === 'open'" [class.btn-outline-primary]="mode !== 'open'" [attr.aria-pressed]="mode === 'open'" [disabled]="!!busy" (click)="choose('open')" i18n="@@mempool.ark.do-open">Open a backup</button></div>
        <ng-container *ngIf="mode === 'lock'">
          <div class="field"><b class="name" aria-hidden="true" i18n="@@mempool.ark.from-ark">Backup from your Ark wallet</b><input id="ark-package-file" type="file" accept=".json,application/json" class="visually-hidden" aria-label="Backup from your Ark wallet" i18n-aria-label="@@mempool.ark.from-ark" [disabled]="!!busy" (change)="loadFile($event, 'package')"><label class="btn btn-outline-primary pick" for="ark-package-file">{{ packageText.trim() ? say.other : say.pick }}</label><p *ngIf="packageText.trim()" class="good" role="status">✓ <span i18n="@@mempool.ark.added">Backup added</span></p>
            <details><summary class="left" i18n="@@mempool.ark.paste-it">Paste it instead</summary><textarea id="ark-package-json" aria-label="Backup" i18n-aria-label="@@mempool.ark.backup" class="form-control" rows="5" [(ngModel)]="packageText" (ngModelChange)="resetStatus()" [disabled]="!!busy" autocomplete="off" spellcheck="false"></textarea></details></div>
        </ng-container>
        <ng-container *ngIf="mode === 'open'">
          <div class="field"><b class="name" aria-hidden="true" i18n="@@mempool.ark.locked">Your locked backup</b><input id="ark-envelope-file" type="file" accept=".json,application/json" class="visually-hidden" aria-label="Your locked backup" i18n-aria-label="@@mempool.ark.locked" [disabled]="!!busy" (change)="loadFile($event, 'envelope')"><label class="btn btn-outline-primary pick" for="ark-envelope-file">{{ envelopeText.trim() ? say.other : say.pick }}</label><p *ngIf="envelopeText.trim()" class="good" role="status">✓ <span i18n="@@mempool.ark.added">Backup added</span></p>
            <details><summary class="left" i18n="@@mempool.ark.paste-it">Paste it instead</summary><textarea id="ark-envelope-json" aria-label="Locked backup" i18n-aria-label="@@mempool.ark.locked-backup" class="form-control" rows="5" [(ngModel)]="envelopeText" (ngModelChange)="resetStatus()" [disabled]="!!busy" autocomplete="off" spellcheck="false"></textarea></details></div>
        </ng-container>
        <div class="field"><label for="ark-backup-passphrase" i18n="@@mempool.ark.password">Password</label><input id="ark-backup-passphrase" type="password" class="form-control" [(ngModel)]="passphrase" (ngModelChange)="resetStatus()" [disabled]="!!busy" [attr.autocomplete]="mode === 'lock' ? 'new-password' : 'current-password'" [attr.aria-describedby]="mode === 'lock' ? 'ark-pass-help' : null"><p *ngIf="mode === 'lock'" id="ark-pass-help" class="quiet" i18n="@@mempool.ark.password-help">At least 12 characters. We cannot recover it.</p></div>
        <div *ngIf="mode === 'lock'" class="field"><label for="ark-backup-confirm" i18n="@@mempool.ark.password-again">Same password again</label><input id="ark-backup-confirm" type="password" class="form-control" [(ngModel)]="confirmation" (ngModelChange)="resetStatus()" [disabled]="!!busy" autocomplete="new-password"></div>
        <button *ngIf="mode === 'lock'" type="button" class="btn btn-primary wide" (click)="exportBackup()" [disabled]="busy || !packageText || !passphrase || !confirmation">{{ busy === 'export' ? say.locking : say.lock }}</button>
        <button *ngIf="mode === 'open'" type="button" class="btn btn-primary wide" (click)="importBackup()" [disabled]="busy || !envelopeText || !passphrase">{{ busy === 'import' ? say.opening : say.open }}</button>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
        <p *ngIf="status" class="good" role="status">✓ {{ status }}</p>
        <button *ngIf="mode === 'open' && status && packageText" type="button" class="btn btn-outline-primary wide" (click)="saveOpened()" i18n="@@mempool.ark.save-open">Save the open file</button>
        <p class="lock quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.500" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span i18n="@@mempool.ark.stays">Nothing leaves this device.</span></p>
      </section>
    </div>
  `,
  styles: [ARK_STYLES, `
    .modes { display: grid; gap: 8px; grid-template-columns: 1fr 1fr; width: 100%; }
    .modes .btn { padding-inline: 8px; }
    .left { font-weight: 400; justify-content: flex-start; }
    .lock { align-items: center; display: flex; gap: 8px; }
    .lock svg { fill: none; flex: none; height: 22px; stroke: currentColor; stroke-width: 1.800; width: 22px; }
  `],
})
export class ArkBackupsComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    pick: $localize`:@@mempool.ark.pick:Choose file`,
    other: $localize`:@@mempool.ark.other-file:Choose another file`,
    locking: $localize`:@@mempool.ark.locking:Locking…`,
    lock: $localize`:@@mempool.ark.lock-save:Lock and save`,
    opening: $localize`:@@mempool.ark.opening:Opening…`,
    open: $localize`:@@mempool.ark.open:Open`,
  };
  mode: 'lock' | 'open' = 'lock';
  /** Each side starts clean, so a password typed for one is never used for the other. */
  choose(mode: 'lock' | 'open'): void { if (mode !== this.mode) { this.clearWorkspace(); this.mode = mode; } }
  saveOpened(): void { saveFile('ark-backup.json', this.packageText); }
  packageText = '';
  envelopeText = '';
  passphrase = '';
  confirmation = '';
  busy: 'export' | 'import' | 'file' | null = null;
  error: string | null = null;
  status: string | null = null;
  private generation = 0;
  private networkSubscription: Subscription;

  constructor(private state: StateService, private cdr: ChangeDetectorRef) {
    this.networkSubscription = this.state.networkChanged$.subscribe(() => {
      this.clearWorkspace();
      this.cdr.markForCheck();
    });
  }

  resetStatus(): void { this.error = null; this.status = null; }

  clearWorkspace(): void {
    this.generation++;
    this.packageText = ''; this.envelopeText = ''; this.passphrase = ''; this.confirmation = '';
    this.busy = null;
    this.resetStatus();
  }

  async loadFile(event: Event, kind: 'package' | 'envelope'): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy) return;
    this.resetStatus();
    const generation = ++this.generation;
    this.busy = 'file';
    try {
      if (file.size > (kind === 'package' ? MAX_VPACK_BYTES : MAX_VPACK_ENVELOPE_BYTES)) throw new Error($localize`:@@mempool.ark.too-big:This file is too big.`);
      const text = await file.text();
      if (generation !== this.generation) return;
      if (kind === 'package') {
        validateBackupPackage(text, this.state.network);
        this.packageText = text;
      } else { this.envelopeText = text; }
    } catch (error) {
      if (generation === this.generation) this.error = error instanceof Error ? error.message : $localize`:@@mempool.ark.unread:Could not read this file.`;
    } finally {
      if (generation === this.generation) { this.busy = null; this.cdr.markForCheck(); }
    }
  }

  async exportBackup(): Promise<void> {
    if (this.busy) return;
    this.resetStatus();
    if (this.passphrase !== this.confirmation) { this.error = $localize`:@@mempool.ark.no-match:Passwords do not match.`; return; }
    const generation = ++this.generation;
    this.busy = 'export';
    try {
      const envelope = await sealVpack(this.packageText, this.passphrase, this.state.network);
      if (generation !== this.generation) return;
      const url = URL.createObjectURL(new Blob([envelope], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'vpack-encrypted-backup.json';
      document.body.appendChild(anchor);
      try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); }
      this.status = $localize`:@@mempool.ark.is-locked:Locked. Check your downloads.`;
    } catch (error) {
      if (generation === this.generation) this.error = error instanceof Error ? error.message : $localize`:@@mempool.ark.no-lock:Could not lock the backup.`;
    } finally {
      if (generation === this.generation) { this.passphrase = ''; this.confirmation = ''; this.busy = null; this.cdr.markForCheck(); }
    }
  }

  async importBackup(): Promise<void> {
    if (this.busy) return;
    this.resetStatus();
    const generation = ++this.generation;
    this.busy = 'import';
    try {
      const text = await openVpack(this.envelopeText, this.passphrase, this.state.network);
      if (generation !== this.generation) return;
      this.packageText = text;
      this.status = $localize`:@@mempool.ark.is-open:Opened. Save it to use it.`;
    } catch (error) {
      if (generation === this.generation) this.error = error instanceof Error ? error.message : $localize`:@@mempool.ark.no-open:Could not open the backup.`;
    } finally {
      if (generation === this.generation) { this.passphrase = ''; this.confirmation = ''; this.busy = null; this.cdr.markForCheck(); }
    }
  }

  ngOnDestroy(): void { this.networkSubscription.unsubscribe(); this.clearWorkspace(); }
}
