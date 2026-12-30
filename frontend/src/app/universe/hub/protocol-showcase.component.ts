import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, map, of, startWith } from 'rxjs';
import { CollectionCardComponent } from './collection-card.component';
import { TokenRowComponent } from './token-row.component';
import { HubToken, RankedCollection, TokenKind, UniverseHubService } from './universe-hub.service';

const TOKEN_PROTOCOLS: Readonly<Record<string, TokenKind>> = { runes: 'runes', alkanes: 'alkanes', op_return: 'op20' };

/**
 * A protocol's own artwork at the top of its page: Ordinals shows its
 * collections, token protocols show their top tokens.
 */
@Component({
  selector: 'app-protocol-showcase',
  standalone: true,
  imports: [CommonModule, RouterModule, CollectionCardComponent, TokenRowComponent],
  template: `
    <section class="ps" *ngIf="collections$ | async as list" aria-label="Top collections" i18n-aria-label="@@mempool.show.top-collections">
      <div class="hub-head">
        <div class="hub-title-row"><h2 i18n="@@mempool.show.top-collections">Top collections</h2></div>
        <a class="see-all" routerLink="/collections"><span i18n="@@mempool.show.see-all">See all</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </a>
      </div>
      <div class="c-grid" *ngIf="list.length; else skel" role="list">
        <app-collection-card *ngFor="let c of list; let i = index" role="listitem" [collection]="c" [eager]="i < 5"></app-collection-card>
      </div>
      <ng-template #skel><div class="c-grid" aria-hidden="true"><span *ngFor="let s of five" class="skel" style="aspect-ratio:1"></span></div></ng-template>
    </section>

    <section class="ps" *ngIf="tokens$ | async as rows" aria-label="Top tokens" i18n-aria-label="@@mempool.show.top-tokens">
      <div class="hub-head">
        <div class="hub-title-row"><h2 i18n="@@mempool.show.top-tokens">Top tokens</h2></div>
        <a class="see-all" routerLink="/tokens" [queryParams]="kind === 'runes' ? null : { tab: kind }"><span i18n="@@mempool.show.see-all">See all</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </a>
      </div>
      <div class="t-list" *ngIf="rows.length; else rowSkel">
        <app-token-row *ngFor="let t of rows; let i = index" [token]="t" [rank]="i + 1"></app-token-row>
      </div>
      <ng-template #rowSkel><div class="t-list" aria-hidden="true"><span *ngFor="let s of five" class="skel" style="height:72px"></span></div></ng-template>
    </section>
  `,
  styleUrls: ['./protocol-showcase.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolShowcaseComponent implements OnChanges {
  @Input() protocolId = '';

  readonly five = Array.from({ length: 5 });
  kind: TokenKind | null = null;
  collections$: Observable<RankedCollection[] | null> = of(null);
  tokens$: Observable<HubToken[] | null> = of(null);

  constructor(private hub: UniverseHubService) {}

  ngOnChanges(): void {
    const id = (this.protocolId || '').toLowerCase();
    this.kind = TOKEN_PROTOCOLS[id] || null;
    // Loading shows as an empty list (skeleton); a failed read hides the section.
    this.collections$ = id === 'ordinals'
      ? this.hub.ranked$().pipe(map(list => list ? list.slice(0, 10) : null), startWith([] as RankedCollection[]))
      : of(null);
    this.tokens$ = this.kind
      ? this.hub.tokens$(this.kind).pipe(map(rows => rows ? rows.slice(0, 8) : null), startWith([] as HubToken[]))
      : of(null);
  }
}
