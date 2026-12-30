import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HubArtComponent } from './hub-art.component';
import { RankedCollection, formatBtc, formatCount } from './universe-hub.service';

/** A collection as its cover art, name, floor and size. */
@Component({
  selector: 'app-collection-card',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent],
  template: `
    <a class="c-card" [routerLink]="['/collection', collection.slug]" [attr.aria-label]="collection.name">
      <span class="c-art">
        <app-hub-art [src]="collection.image" [name]="collection.name" [eager]="eager" size="medium"></app-hub-art>
        <span class="c-floor" *ngIf="collection.floor?.floor as floor">{{ formatBtc(floor) }} BTC</span>
      </span>
      <span class="c-name">
        <span>{{ collection.name }}</span>
        <svg *ngIf="collection.verified" class="verified" width="16" height="16" viewBox="0 0 24 24" aria-label="Verified" role="img"><path fill="currentColor" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3 3.2.1z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M8 12.2l2.7 2.6L16.2 9.3"/></svg>
      </span>
      <span class="c-meta">
        {{ formatCount(collection.items) }} items
        <ng-container *ngIf="collection.floor?.change7d as change">
          · <span [class.up]="change > 0" [class.down]="change < 0">{{ change > 0 ? '+' : '' }}{{ change | number:'1.0-1' }}%</span>
        </ng-container>
        <ng-container *ngIf="collection.floor?.floor && collection.floor?.age as age">
          · <span class="c-age" i18n="@@universe.hub.floor-age">Floor from {{ age }}</span>
        </ng-container>
      </span>
    </a>
  `,
  styleUrls: ['./collection-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionCardComponent {
  @Input({ required: true }) collection!: RankedCollection;
  @Input() eager = false;

  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
}
