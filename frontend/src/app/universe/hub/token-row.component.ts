import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HubArtComponent } from './hub-art.component';
import { HubToken, formatBtc, formatCount, formatSats } from './universe-hub.service';

/** One token as a row: art, name, one market line and its price. */
@Component({
  selector: 'app-token-row',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent],
  template: `
    <ng-template #body>
      <span class="rank">{{ rank }}</span>
      <span class="t-art"><app-hub-art [src]="token.image" [name]="token.name" [symbol]="token.symbol" size="small"></app-hub-art></span>
      <span class="t-main">
        <span class="t-name">{{ breakable(token.name) }}<span class="t-sym" *ngIf="token.symbol && token.symbol.length <= 3"> {{ token.symbol }}</span></span>
        <span class="t-sub" *ngIf="token.kind === 'runes' && token.volume">{{ formatBtc(token.volume) }} BTC · 7d</span>
        <span class="t-sub" *ngIf="token.kind === 'alkanes'">{{ formatCount(token.holders) }} holders</span>
        <span class="t-sub" *ngIf="token.kind === 'op20'">{{ formatCount(token.holders) }} holders</span>
      </span>
      <span class="t-num" *ngIf="token.kind !== 'op20'">
        {{ formatSats(token.price) }}
        <small *ngIf="token.change !== null" [class.up]="token.change > 0" [class.down]="token.change < 0">{{ token.change > 0 ? '+' : '' }}{{ token.change | number:'1.0-1' }}%</small>
      </span>
      <span class="t-num" *ngIf="token.kind === 'op20'">
        {{ (token.progress ?? 0) * 100 | number:'1.0-0' }}%
        <span class="bar" aria-hidden="true"><i [style.width.%]="(token.progress ?? 0) * 100"></i></span>
      </span>
    </ng-template>
    <a *ngIf="!token.external" class="t-row" [routerLink]="token.link" [attr.aria-label]="token.name">
      <ng-container *ngTemplateOutlet="body"></ng-container>
    </a>
    <a *ngIf="token.external" class="t-row" [href]="token.link" target="_blank" rel="noopener" [attr.aria-label]="token.name + ' (opens Bitcoin Universe)'">
      <ng-container *ngTemplateOutlet="body"></ng-container>
    </a>
  `,
  styleUrls: ['./token-row.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenRowComponent {
  @Input({ required: true }) token!: HubToken;
  @Input() rank = 1;

  /** Lets a long rune name wrap after a spacer dot. */
  breakable(name: string): string { return name.replace(/•/g, '•\u200b'); }

  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
  readonly formatSats = formatSats;
}
