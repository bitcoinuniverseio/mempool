import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

const known = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
export const sats = (n: unknown): string => known(n) ? n.toLocaleString('en-US') + (n === 1 ? ' sat' : ' sats') : $localize`:@@mempool.ark.unknown:Not known`;

/** Blocks as time. A block takes about ten minutes. */
export function waits(blocks: unknown): string {
  if (!known(blocks)) { return $localize`:@@mempool.ark.unknown:Not known`; }
  if (blocks === 0) { return $localize`:@@mempool.ark.no-wait:No wait`; }
  const minutes = blocks * 10, days = Math.round(minutes / 1440), hours = Math.round(minutes / 60);
  return minutes >= 2160 ? $localize`:@@mempool.ark.days:About ${days}:INTERPOLATION: days` : minutes >= 90 ? $localize`:@@mempool.ark.hours:About ${hours}:INTERPOLATION: hours` : $localize`:@@mempool.ark.minutes:About ${minutes}:INTERPOLATION: minutes`;
}

export interface ExitSummary { gets: number | null; fee: number | null; extra: number | null; sends: number | null; wait: string; psbt: string | null; }
/** The few numbers of an exit plan a person needs. Whatever the server left open stays open. */
export function exitSummary(plan: any): ExitSummary {
  const leaf = plan?.leaf_sweep, n = (v: unknown): number | null => known(v) ? v : null;
  const delay = leaf?.script_csv_delay;
  return {
    gets: n(leaf?.recovery_amount_sats), fee: n(leaf?.fee_sats), extra: n(plan?.additional_fee_required_sats),
    sends: Array.isArray(plan?.stages) ? plan.stages.length + (leaf ? 1 : 0) : null,
    wait: waits(delay?.unit === 'blocks' ? delay.value : null),
    psbt: typeof leaf?.unsigned_psbt === 'string' && leaf.unsigned_psbt ? leaf.unsigned_psbt : null,
  };
}

/** Hands a file to the person. */
export function saveFile(name: string, content: BlobPart, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type })), link = document.createElement('a');
  link.href = url; link.download = name; document.body.appendChild(link);
  try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); }
}

/** The heading and tabs of the Ark safety pages. */
@Component({
  selector: 'app-ark-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Ark pages" i18n-aria-label="@@mempool.ark.pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/ark' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 10px; }
  `],
})
export class ArkHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.ark.t-start:Start`, path: '', also: ['/ark/providers'] }, { name: $localize`:@@mempool.ark.t-safety:Safety`, path: '/vpack', also: ['/ark/vpack/translate'] }, { name: $localize`:@@mempool.ark.t-out:Get out`, path: '/exit', also: ['/ark/exit/simulate'] }, { name: $localize`:@@mempool.ark.t-backup:Back up`, path: '/backups' }, { name: $localize`:@@mempool.ark.t-check:Check a coin`, path: '/vpack/verify' }];
}

/** From Ark, past a provider that is gone, back to Bitcoin. */
@Component({
  selector: 'app-ark-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 340 116" aria-hidden="true">
      <rect x="14" y="22" width="48" height="80" rx="9" /><path d="M32 92h12" /><image href="/resources/universe/brands/arkade.png" x="24" y="38" width="28" height="28" />
      <path class="off" d="M118 74h44a14 14 0 0 0 2-28 21 21 0 0 0-40-5 17 17 0 0 0-6 33zM132 50l18 16M150 50l-18 16" />
      <path class="hot" d="M74 88c36 20 104 20 142 0M206 84l11 3-4 11" />
      <path d="M232 46l30-15 30 15v36l-30 15-30-15zM232 46l30 15 30-15M262 61v36" /><image href="/resources/universe/chains/bitcoin.svg" x="296" y="20" width="30" height="30" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(420px, 40vw, 588px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); stroke-width: 4; }
    .off { stroke: var(--u-state-unavailable); }
  `],
})
export class ArkPictureComponent {}

/** Takes a backup from a file, or pasted. */
@Component({
  selector: 'app-ark-file', standalone: true, imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <b class="name" aria-hidden="true">{{ label }}</b>
    <input [id]="id" type="file" class="visually-hidden" [attr.aria-label]="label" accept=".json,application/json" (change)="read($event)">
    <label class="btn btn-outline-primary pick" [for]="id">{{ text.trim() ? say.other : say.pick }}</label>
    <p *ngIf="text.trim() && !error" class="added" role="status"><span aria-hidden="true">✓</span> <span i18n="@@mempool.ark.added">Backup added</span></p>
    <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
    <details><summary i18n="@@mempool.ark.paste-it">Paste it instead</summary><textarea class="form-control" rows="5" aria-label="Paste your Ark backup" i18n-aria-label="@@mempool.ark.paste" autocomplete="off" spellcheck="false" [ngModel]="text" (ngModelChange)="set($event)"></textarea></details>
  `,
  styles: [`
    :host { display: grid; gap: 8px; text-align: left; width: 100%; }
    :host { position: relative; }
    .name { font-size: 1.1rem; }
    .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; }
    .pick:not(.btn-primary) { width: 100%; }
    input:focus-visible + .pick { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
    input:disabled + .pick { opacity: 0.6; }
    p { margin: 0; }
    .added { color: var(--u-state-proven); font-weight: 700; }
    summary { align-items: center; cursor: pointer; display: flex; min-height: 44px; }
  `],
})
export class ArkFileComponent {
  /** Words the template chooses between. */
  readonly say = {
    pick: $localize`:@@mempool.ark.pick:Choose file`,
    other: $localize`:@@mempool.ark.other-file:Choose another file`,
  };
  private static count = 0;
  readonly id = 'ark-file-' + ++ArkFileComponent.count;
  @Input() label = $localize`:@@mempool.ark.your-backup:Your Ark backup`;
  @Input() text = '';
  @Output() textChange = new EventEmitter<string>();
  error = '';
  private readonly cd = inject(ChangeDetectorRef);
  set(text: string): void { this.error = ''; this.text = text; this.textChange.emit(text); }
  async read(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    if (!file) { return; }
    if (file.size > 2_100_000) { this.set(''); this.error = $localize`:@@mempool.ark.too-big:This file is too big.`; input.value = ''; return; }
    try { this.set(await file.text()); } catch { this.set(''); this.error = $localize`:@@mempool.ark.unread:Could not read this file.`; }
    this.cd.markForCheck();
  }
}

export const ARK_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .quiet { color: var(--u-text-secondary); }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .big { font-size: clamp(1.7rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
  .field { display: grid; gap: 8px; text-align: left; width: 100%; }
  .field label { font-size: 1.1rem; font-weight: 700; margin: 0; }
  .field input, .field select { min-height: 52px; }
  .wide { width: 100%; }
  .field { position: relative; }
  .field .name { font-size: 1.1rem; }
  .field label.pick { font-size: 1rem; }
  .pick:not(.btn-primary) { width: 100%; }
  input:focus-visible + .pick { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
  input:disabled + .pick { opacity: 0.6; }
  .facts { list-style: none; margin: 0; padding: 0; width: 100%; }
  .facts li { border-top: 1px solid var(--u-border); display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: space-between; padding: 12px 0; text-align: left; }
  .facts li > :last-child { font-weight: 700; }
  .note { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 16px; width: 100%; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  .more { margin: 8px 0 0; text-align: left; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
