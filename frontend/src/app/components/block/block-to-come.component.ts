import { ChangeDetectionStrategy, Component, Input, LOCALE_ID, OnChanges, inject } from '@angular/core';
import { CommonModule, formatNumber } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SeoService } from '@app/services/seo.service';

/** How fast blocks arrive now, and how many are left until Bitcoin corrects that. */
export interface BlockPace { adjustedTimeAvg: number; remainingBlocks: number }

const TEN_MINUTES = 600_000, DAY = 86_400_000, HALVING = 210_000, TWO_DAYS = 288, YEAR = 52_560;

/**
 * When a block should be mined. Bitcoin steers back to ten minutes a block
 * every 2,016 blocks, so today's pace only counts until the next correction.
 * Null for a number more than a hundred years away.
 */
export function whenMined(height: number, tip: number, now: number, pace: BlockPace | null = null): Date | null {
  const gap = height - tip;
  if (!(gap <= YEAR * 100)) { return null; }
  const usable = !!pace && pace.adjustedTimeAvg > 60_000 && pace.adjustedTimeAvg < 3_600_000 && pace.remainingBlocks >= 0;
  const atPace = usable ? Math.min(gap, pace.remainingBlocks) : 0;
  return new Date(now + (usable ? atPace * pace.adjustedTimeAvg : 0) + (gap - atPace) * TEN_MINUTES);
}

/**
 * The first and last day to expect it. Measured over all difficulty changes
 * from September 2025 to December 2026: from 4 weeks up to a year ahead, the
 * estimate was never off by more than two days plus 1% of the time left.
 */
export function windowFor(when: Date, now: number): [Date, Date] {
  const left = when.getTime() - now, room = Math.max(DAY, Math.min(left * 0.15, 2 * DAY + left * 0.01));
  return [new Date(when.getTime() - room), new Date(when.getTime() + room)];
}

/** A calendar entry for the first day the block can be expected, with the link to this page. */
export function calendarEntry(height: number, from: Date, link: string, title: string, now: number): string {
  const day = (time: number): string => new Date(time).toISOString().slice(0, 10).replace(/-/g, '');
  const text = (value: string): string => value.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\s+/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Universe Explorer//Blocks//EN', 'BEGIN:VEVENT',
    `UID:block-${height}@explorer.bitcoinuniverse.io`, `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;VALUE=DATE:${day(from.getTime())}`, `DTEND;VALUE=DATE:${day(from.getTime() + DAY)}`,
    `SUMMARY:${text(title)}`, `URL:${link}`, `DESCRIPTION:${link}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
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
      <ng-container *ngIf="!near">
        <p class="count">{{ toGo(height - tip) }}</p>
        <p *ngIf="between">{{ days }}</p>
        <p *ngIf="when && !between">{{ soon ? say.around : say.in }}&ngsp;<b>{{ when | date:format }}</b></p>
        <p *ngIf="!when">{{ say.farAway }}</p>
        <p *ngIf="halving">{{ halving }}</p>
      </ng-container>
      <p class="quiet">{{ near ? say.anyMinute : between || soon ? say.stay : '' }}</p>
      <div class="acts">
        <button *ngIf="between" type="button" class="btn btn-primary" (click)="remind()" i18n="@@mempool.to-come.calendar">Add to calendar</button>
        <a class="btn" [class.btn-primary]="!between" [class.btn-secondary]="between" [routerLink]="['/block' | relativeUrl, tip]" i18n="@@mempool.to-come.see">See the newest block</a>
      </div>
    </section>
  `,
  styles: [`
    .to-come { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 1.5rem auto; max-width: 34rem; padding: 2rem 1rem; text-align: center; }
    .way { align-items: center; display: flex; justify-content: center; margin-bottom: 1.5rem; }
    .cube { align-items: center; background: var(--u-brand); border: 2px solid var(--u-brand); border-radius: var(--u-radius-md); color: var(--u-brand-contrast); display: flex; font-weight: 700; justify-content: center; font-variant-numeric: tabular-nums; max-width: 45%; min-height: 6rem; min-width: 6rem; overflow-wrap: break-word; padding: .25rem .75rem; }
    .later { background: transparent; border-color: var(--u-border-strong); border-style: dashed; color: var(--u-text-primary); }
    i { border-top: 3px dotted var(--u-border-strong); flex: 0 1 6rem; margin: 0 .5rem; min-width: 1.5rem; }
    h2 { font-size: 1.5rem; font-weight: 700; margin: 0 0 .5rem; }
    p { margin: 0 0 .25rem; }
    .count { font-size: 1.25rem; font-variant-numeric: tabular-nums; }
    .quiet { color: var(--u-text-secondary); margin: .5rem 0 1.25rem; }
    .acts { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: center; }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 44px; }
  `],
})
export class BlockToComeComponent implements OnChanges {
  private readonly seo = inject(SeoService);
  private readonly dates = new Intl.DateTimeFormat(inject(LOCALE_ID), { day: 'numeric', month: 'long', year: 'numeric' });
  private readonly locale = inject(LOCALE_ID);
  readonly say = {
    notHere: $localize`:@@mempool.to-come.not-here:Not here yet`,
    notMined: $localize`:@@mempool.to-come.not-mined:Not mined yet`,
    around: $localize`:@@mempool.to-come.around:Expected around`,
    in: $localize`:@@mempool.to-come.in:Expected in`,
    farAway: $localize`:@@mempool.to-come.far:More than 100 years away.`,
    anyMinute: $localize`:@@mempool.to-come.any:It can arrive any minute.`,
    stay: $localize`:@@mempool.to-come.stay:The block shows here when it is mined.`,
  };
  toGo(blocks: number): string { return $localize`:@@mempool.to-come.go:${this.number(blocks)}:n: blocks to go`; }
  private number(value: number): string { return formatNumber(value, this.locale, '1.0-8'); }
  @Input() tip = 0;
  @Input() height = 0;
  @Input() pace: BlockPace | null = null;
  when: Date | null = null;
  /** The days to expect it, for a block between two days and a year away. */
  between: [Date, Date] | null = null;
  days = '';
  halving: string | null = null;

  /** Every new block brings a new count, and with it a new estimate. */
  ngOnChanges(): void {
    const now = Date.now(), gap = this.height - this.tip;
    this.when = whenMined(this.height, this.tip, now, this.pace);
    this.between = this.when && gap > TWO_DAYS && gap <= YEAR ? windowFor(this.when, now) : null;
    this.days = this.between ? $localize`:@@mempool.to-come.between:Expected between ${this.dates.format(this.between[0])}:from: and ${this.dates.format(this.between[1])}:to:` : '';
    const reward = this.height % HALVING === 0 ? Math.floor(5e9 / 2 ** (this.height / HALVING)) / 1e8 : 0;
    this.halving = reward ? $localize`:@@mempool.to-come.halving:A halving block. From here miners make ${this.number(reward)}:n: new BTC per block.` : null;
    const block = this.number(this.height);
    this.seo.setTitle($localize`:@@mempool.to-come.title:Block ${block}:block:: ${this.number(gap)}:n: to go`);
    this.seo.setDescription($localize`:@@mempool.to-come.about:Bitcoin block ${block}:block: is not mined yet. See how many blocks are left and when to expect it.`);
  }
  remind(): void {
    if (!this.between) { return; }
    const block = this.number(this.height);
    const title = $localize`:@@mempool.to-come.reminder:Bitcoin block ${block}:block: is close`;
    const entry = calendarEntry(this.height, this.between[0], location.origin + location.pathname, title, Date.now());
    const url = URL.createObjectURL(new Blob([entry], { type: 'text/calendar;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = `bitcoin-block-${this.height}.ics`; document.body.appendChild(link);
    link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** Another node may already have the next one or two. */
  get near(): boolean { return this.height - this.tip <= 2; }
  /** Within two days the hour is worth saying; years away, only the month or the year is. */
  get soon(): boolean { return this.height - this.tip <= TWO_DAYS; }
  get format(): string { return this.soon ? 'd MMMM, HH:mm' : this.height - this.tip > YEAR * 10 ? 'y' : 'MMMM y'; }
}
