import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Blocks as a wait people know. Ten minutes a block is an average, so it says "about". */
export function waitLabel(blocks: number): string {
  const hours = blocks / 6;
  if (hours < 1) { return $localize`:@@mempool.upg-say.minutes:About ${Math.max(1, Math.round(blocks * 10))}:n: minutes`; }
  const days = Math.round(hours / 24);
  if (hours < 23.5) { const h = Math.round(hours); return h === 1 ? $localize`:@@mempool.upg-say.hour1:About 1 hour` : $localize`:@@mempool.upg-say.hours:About ${h}:n: hours`; }
  return days === 1 ? $localize`:@@mempool.upg-say.day-about:About 1 day` : $localize`:@@mempool.upg-say.days:About ${days}:n: days`;
}

/** How a vault protects coins: locked, a wait, then paid, with the backup key able to stop it. */
@Component({
  selector: 'app-vault-path',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol>
      <li>
        <svg viewBox="0 0 48 48" aria-hidden="true"><rect class="fill" x="10" y="21" width="28" height="20" rx="5" /><path d="M16 21v-6a8 8 0 0 1 16 0v6" /><path class="on" d="M24 28v6" /></svg>
        <b i18n="@@mempool.vault-path.locked">Locked</b>
      </li>
      <li>
        <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="16" /><path d="M24 14v10l7 5" /></svg>
        <b>{{ wait }}</b>
      </li>
      <li>
        <svg viewBox="0 0 48 48" aria-hidden="true"><circle class="fill" cx="24" cy="24" r="16" /><path class="on" d="M16 24l6 6l11 -12" /></svg>
        <b i18n="@@mempool.vault-path.paid-out">Paid out</b>
      </li>
    </ol>
    <p>
      <svg viewBox="0 0 48 48" aria-hidden="true"><path class="fill" d="M24 6l16 6v11c0 10 -7 16 -16 19c-9 -3 -16 -9 -16 -19v-11z" /><path class="on" d="M19 19l10 10M29 19l-10 10" /></svg>
      <b i18n="@@mempool.vault-path.theft-the-backup-key-stops-it-duri">Theft? The backup key stops it during the wait.</b>
    </p>
  `,
  styles: [`
    :host { background: var(--u-surface-sunken); border-radius: 12px; display: block; padding: 16px; }
    ol { display: flex; list-style: none; margin: 0; padding: 0; }
    li { align-items: center; display: flex; flex: 1; flex-direction: column; gap: 6px; position: relative; text-align: center; }
    li + li::before { border-top: 3px dotted var(--u-text-secondary); content: ''; position: absolute; right: calc(50% + 30px); top: 23px; width: calc(100% - 60px); }
    svg { flex: none; height: 48px; width: 48px; }
    path, rect, circle { fill: none; stroke: var(--u-text-secondary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .fill { fill: var(--u-brand); stroke: none; }
    .on { stroke: var(--u-brand-contrast); }
    p { align-items: center; border-top: 1px solid var(--u-border); display: flex; gap: 12px; margin: 16px 0 0; padding-top: 12px; }
    p svg { height: 36px; width: 36px; }
  `],
})
export class VaultPathComponent {
  @Input({ required: true }) blocks = 144;
  get wait(): string { return waitLabel(this.blocks); }
}
