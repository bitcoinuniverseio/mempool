import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** Name and tabs shared by every Lightning health page. */
@Component({
  selector: 'app-lightning-head',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header><img src="/resources/universe/brands/lightning.png" alt="" width="48" height="48"><h1>{{ title }}</h1></header>
    <nav class="nav nav-pills" aria-label="Lightning health pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="('/lightning/resilience' + tab.path) | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    header { align-items: center; display: flex; gap: 12px; }
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); margin: 0; }
    img { border-radius: 12px; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 10px; }
    @media (min-width: 480px) { nav { gap: 4px; } .nav-link { padding-inline: 16px; } }
  `],
})
export class LightningHeadComponent {
  @Input() title = 'Lightning health';
  readonly tabs = [
    { name: 'Try it', path: '/simulate' }, { name: 'Channels', path: '' }, { name: 'Protection', path: '/mitigations' }, { name: 'Messages', path: '/onion-messages' },
  ];
}

/** Every payment slot of a channel as a dot. Taken ones are filled. */
@Component({
  selector: 'app-slot-grid',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg *ngIf="total > 0" [attr.viewBox]="'0 0 ' + columns + ' ' + rows" [style.max-width.px]="columns * 26" role="img" [attr.aria-label]="label">
      <circle *ngFor="let i of dots" [attr.cx]="i % columns + 0.5" [attr.cy]="row(i) + 0.5" r="0.36" [class.taken]="i < used" [class.full]="used >= total" />
    </svg>
  `,
  styles: [`
    :host { display: block; }
    svg { display: block; margin: 0 auto; width: 100%; }
    circle { fill: var(--u-surface-inset); stroke: var(--u-border-strong); stroke-width: 0.06; transition: fill 200ms ease; }
    .taken { fill: var(--u-state-pending); stroke: var(--u-state-pending); }
    .taken.full { fill: var(--u-state-unavailable); stroke: var(--u-state-unavailable); }
    @media (prefers-reduced-motion: reduce) { circle { transition: none; } }
  `],
})
export class SlotGridComponent {
  dots: number[] = [];
  columns = 1;
  rows = 1;
  private count = 0;
  @Input() used = 0;
  @Input() set total(value: number | null) {
    // 483 each way is the most the network allows; both ways together make 966.
    this.count = Math.min(Math.max(Math.trunc(Number(value) || 0), 0), 966);
    this.columns = Math.max(1, Math.ceil(Math.sqrt(this.count * 2)));
    this.rows = Math.max(1, Math.ceil(this.count / this.columns));
    this.dots = Array.from({ length: this.count }, (_, i) => i);
  }
  get total(): number { return this.count; }
  get label(): string { return `${this.used.toLocaleString('en-US')} of ${this.count.toLocaleString('en-US')} payment slots taken`; }
  row(i: number): number { return Math.floor(i / this.columns); }
}

/** One line of a channel list: how full it is, drawn as a bar. */
@Component({
  selector: 'app-channel-rows',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      <li *ngFor="let channel of channels">
        <a [routerLink]="['/lightning/resilience/channel' | relativeUrl, channel.short_channel_id]">
          <span class="id">{{ channel.short_channel_id }}</span>
          <span class="size">{{ channel.capacity_sats | number }} sats</span>
          <span class="bar" aria-hidden="true"><i *ngIf="channel.htlc_slot_utilization_pct > 0" [style.width.%]="channel.htlc_slot_utilization_pct" [class.high]="channel.htlc_slot_utilization_pct >= 80"></i></span>
          <span class="use">{{ channel.htlc_slots_in_use | number }}<ng-container *ngIf="channel.htlc_slot_capacity !== null"> of {{ channel.htlc_slot_capacity | number }}</ng-container> slots taken</span>
        </a>
      </li>
    </ul>
  `,
  styles: [`
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); list-style: none; margin: 0; padding: 0; }
    a { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 8px 12px; grid-template-columns: 1fr auto; padding: 16px; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    .id { font-weight: 700; }
    .size, .use { color: var(--u-text-secondary); }
    .bar { background: var(--u-surface-inset); border-radius: 999px; grid-column: 1 / -1; height: 12px; overflow: hidden; }
    .bar i { background: var(--u-state-pending); border-radius: 999px; display: block; height: 100%; min-width: 4px; }
    .bar i.high { background: var(--u-state-unavailable); }
    .use { grid-column: 1 / -1; }
  `],
})
export class ChannelRowsComponent {
  @Input() channels: any[] = [];
}

/** Nothing measured: say so once, and offer the page that always works. */
@Component({
  selector: 'app-lightning-empty',
  standalone: true,
  imports: [RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section>
      <svg viewBox="0 0 240 96" aria-hidden="true"><path class="pipe" d="M56 48h128" /><circle class="end" cx="36" cy="48" r="28" /><circle class="end" cx="204" cy="48" r="28" /><path class="bolt" d="M40 30 26 52h9l-3 14 14-22h-9zM208 30l-14 22h9l-3 14 14-22h-9z" /><g class="slot"><circle cx="78" cy="48" r="6" /><circle cx="99" cy="48" r="6" /><circle cx="120" cy="48" r="6" /><circle cx="141" cy="48" r="6" /><circle cx="162" cy="48" r="6" /></g></svg>
      <h2>{{ title }}</h2>
      <a class="btn btn-primary" [routerLink]="'/lightning/resilience/simulate' | relativeUrl">Fill a channel yourself</a>
    </section>
  `,
  styles: [`
    section { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 16px; padding: 40px 16px; text-align: center; }
    svg { max-width: 320px; width: 100%; }
    .pipe { stroke: var(--u-border-strong); stroke-width: 26; }
    .end { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 2.5; }
    .bolt { fill: var(--u-brand); }
    .slot circle { fill: var(--u-surface-raised); stroke: var(--u-text-muted); stroke-width: 2; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 48px; }
  `],
})
export class LightningEmptyComponent {
  @Input() title = 'No channel readings yet';
}
