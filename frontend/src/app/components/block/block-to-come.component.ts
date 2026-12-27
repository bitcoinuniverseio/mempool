import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** When a block should be mined, at ten minutes a block. Null when that is not a date anybody can use. */
export function whenMined(height: number, tip: number, now: number): Date | null {
  const when = new Date(now + (height - tip) * 600_000);
  return Number.isFinite(when.getTime()) && when.getUTCFullYear() < 10_000 ? when : null;
}

/**
 * The number asked for when it really is ahead of Bitcoin, else null. An
 * unknown newest block, or one three hours old, proves nothing about today.
 */
export function stillToCome(asked: number | null, tip: number, newest: readonly { height: number; timestamp: number }[], now: number): number | null {
  const last = newest.find((block) => block.height === tip);
  return asked !== null && Number.isSafeInteger(asked) && tip > 0 && asked > tip && !!last && now / 1000 - last.timestamp < 10_800 ? asked : null;
}

/** A block number that is still ahead: the newest block, the gap, and the one asked for. */
@Component({
  selector: 'app-block-to-come', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="to-come" role="status">
      <div class="way" aria-hidden="true">
        <span class="cube">{{ tip | number }}</span><i></i><span class="cube later">{{ height | number }}</span>
      </div>
      <h2>{{ near ? say.notHere : say.notMined }}</h2>
      <p *ngIf="near"><ng-container i18n="@@mempool.to-come.newest">The newest block we know is</ng-container>&ngsp;<b>{{ tip | number }}</b></p>
      <p *ngIf="when && !near">{{ soon ? say.around : say.in }}&ngsp;<b>{{ when | date:format }}</b></p>
      <p class="quiet">{{ near ? say.anyMinute : toGo(height - tip) }}</p>
      <a class="btn btn-primary" [routerLink]="['/block' | relativeUrl, tip]" i18n="@@mempool.to-come.see">See the newest block</a>
    </section>
  `,
  styles: [`
    .to-come { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 1.5rem auto; max-width: 34rem; padding: 2rem 1rem; text-align: center; }
    .way { align-items: center; display: flex; justify-content: center; margin-bottom: 1.5rem; }
    .cube { align-items: center; background: var(--u-brand); border: 2px solid var(--u-brand); border-radius: var(--u-radius-md); color: var(--u-brand-contrast); display: flex; font-weight: 700; justify-content: center; font-variant-numeric: tabular-nums; max-width: 45%; min-height: 6rem; min-width: 6rem; overflow-wrap: break-word; padding: .25rem; }
    .later { background: transparent; border-color: var(--u-border-strong); border-style: dashed; color: var(--u-text-primary); }
    i { border-top: 3px dotted var(--u-border-strong); flex: 0 1 6rem; margin: 0 .5rem; min-width: 1.5rem; }
    h2 { font-size: 1.5rem; font-weight: 700; margin: 0 0 .5rem; }
    p { margin: 0 0 .25rem; }
    .quiet { color: var(--u-text-secondary); margin-bottom: 1.25rem; }
    .btn { min-height: 44px; }
  `],
})
export class BlockToComeComponent {
  readonly say = {
    notHere: $localize`:@@mempool.to-come.not-here:Not here yet`,
    notMined: $localize`:@@mempool.to-come.not-mined:Not mined yet`,
    around: $localize`:@@mempool.to-come.around:Expected around`,
    in: $localize`:@@mempool.to-come.in:Expected in`,
    anyMinute: $localize`:@@mempool.to-come.any:It can arrive any minute.`,
  };
  toGo(blocks: number): string { return $localize`:@@mempool.to-come.go:${blocks.toLocaleString('en-US')}:n: blocks to go`; }
  @Input() tip = 0;
  @Input() height = 0;
  private readonly now = Date.now();
  get when(): Date | null { return whenMined(this.height, this.tip, this.now); }
  /** Another node may already have the next one or two. */
  get near(): boolean { return this.height - this.tip <= 2; }
  /** Within two days the hour is worth saying; years away, only the month or the year is. */
  get soon(): boolean { return this.height - this.tip <= 288; }
  get format(): string { return this.soon ? 'd MMMM, HH:mm' : this.height - this.tip > 525_600 ? 'y' : 'MMMM y'; }
}
