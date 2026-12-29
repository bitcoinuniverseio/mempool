import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, catchError, of, switchMap } from 'rxjs';
import { SwapsApiService, SwapsOverview } from './swaps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { BITCOIN, LIGHTNING, LIQUID, SwapHeadComponent } from './swap-look';

/** Every kind of swap, in the words people use for it. */
const WAYS = [
  { path: '/swaps/submarine', name: $localize`:@@mempool.swap.o-bill:Pay a Lightning bill`, from: BITCOIN, to: LIGHTNING },
  { path: '/swaps/reverse', name: $localize`:@@mempool.swap.o-turn:Turn Lightning into bitcoin`, from: LIGHTNING, to: BITCOIN },
  { path: '/swaps/chain', name: $localize`:@@mempool.swap.o-move:Move to Liquid`, from: BITCOIN, to: LIQUID },
];

@Component({
  selector: 'app-swaps-overview',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, SwapHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-swap-head heading="What do you want to do?" i18n-heading="@@mempool.swap.o-title"></app-swap-head>
      <div class="ways">
        <a *ngFor="let way of ways" [routerLink]="way.path | relativeUrl">
          <span class="pair" aria-hidden="true"><img [src]="way.from.logo" alt="" width="60" height="60"><svg viewBox="0 0 32 24"><path d="M2 12h27M20 4l9 8-9 8" /></svg><img [src]="way.to.logo" alt="" width="60" height="60"></span>
          <b>{{ way.name }}</b><span>{{ way.from.name }} → {{ way.to.name }}</span>
        </a>
        <a [routerLink]="'/swaps/recover' | relativeUrl">
          <span class="pair" aria-hidden="true"><svg class="again" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.200M4 4v5h5" /></svg></span>
          <b i18n="@@mempool.swap.o-back">Get my money back</b><span i18n="@@mempool.swap.stuck">My swap is stuck</span>
        </a>
      </div>
      <ng-container *ngIf="overview?.recent_swaps?.length">
        <h2 i18n="@@mempool.swap.o-latest">Latest swaps</h2>
        <ul><li *ngFor="let swap of overview.recent_swaps"><b *ngIf="swap.expected_amount_sats">{{ swap.expected_amount_sats | number }} sats</b><span>{{ words[swap.swap_type] || swapWord }}</span><span *ngIf="swap.status">{{ states[swap.status] || unknownWord }}</span></li></ul>
      </ng-container>
    </div>
  `,
  styles: [`
    .ways { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
    a { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 4px; padding: 28px 16px; text-align: center; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    a b { font-size: 1.2rem; }
    .pair { align-items: center; display: flex; gap: 12px; height: 60px; justify-content: center; margin-bottom: 12px; }
    .pair img { background: #fff; border-radius: 50%; object-fit: contain; }
    svg { color: var(--u-brand); fill: none; height: 26px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 34px; }
    .again { height: 60px; stroke-width: 1.8; width: 60px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 32px 0 12px; }
    ul { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-md); display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 14px 16px; }
    li span:last-child { margin-left: auto; }
    @media (max-width: 575px) { a { align-items: start; display: grid; gap: 0 16px; grid-template-columns: 124px 1fr; padding: 16px; text-align: left; } .pair { gap: 6px; grid-row: 1 / 3; height: 48px; margin: 0; } .pair img { height: 48px; width: 48px; } .pair svg { width: 20px; } .pair .again { height: 48px; width: 48px; } a b { align-self: end; } }
  `],
})
export class SwapsOverviewComponent implements OnInit, OnDestroy {
  readonly ways = WAYS;
  readonly swapWord = $localize`:@@mempool.swap.t-swap:Swap`;
  readonly unknownWord = $localize`:@@mempool.swap.o-unknown:Not known yet`;
  readonly words: Record<string, string> = { submarine: $localize`:@@mempool.swap.o-bl:Bitcoin to Lightning`, reverse: $localize`:@@mempool.swap.w-lightning:Lightning to bitcoin`, chain: $localize`:@@mempool.swap.w-liquid:Bitcoin to Liquid` };
  readonly states: Record<string, string> = { claimed: $localize`:@@mempool.swap.o-done:Done`, completed: $localize`:@@mempool.swap.o-done:Done`, refunded: $localize`:@@mempool.swap.s-refunded:Refunded`, expired: $localize`:@@mempool.swap.o-expired:Ran out of time`, pending: $localize`:@@mempool.swap.o-way:On its way` };
  public overview: SwapsOverview | null = null;
  public loading = true;
  public error = '';
  private sub?: Subscription;

  constructor(private api: SwapsApiService, private cdr: ChangeDetectorRef) {}

  public ngOnInit(): void {
    this.sub = this.api.network$.pipe(switchMap(network => {
      this.overview = null; this.error = ''; this.loading = true; this.cdr.markForCheck();
      return this.api.getOverview$(network).pipe(catchError(err => {
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
        return of(null);
      }));
    })).subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
