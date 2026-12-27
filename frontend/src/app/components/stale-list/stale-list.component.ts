import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { StaleTip, BlockExtended } from '@interfaces/node-api.interface';
import { ApiService } from '@app/services/api.service';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { seoDescriptionNetwork } from '@app/shared/common.utils';

/**
 * Blocks that lost a race, drawn as the fork they were: the shared parent on
 * the left, the block that stayed above, the one that did not below.
 */
@Component({
  selector: 'app-stale-list',
  templateUrl: './stale-list.component.html',
  styleUrls: ['./stale-list.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaleList implements OnInit {
  chainTips$: Observable<StaleTip[]>;
  /** The read failed, which is not the same as no orphaned blocks. */
  unavailable = false;
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  constructor(
    private apiService: ApiService,
    public stateService: StateService,
    private seoService: SeoService,
  ) { }

  ngOnInit(): void {
    this.chainTips$ = this.reload$.pipe(
      switchMap(() => this.apiService.getStaleTips$().pipe(
        map((chainTips) => (chainTips ?? []).filter((chainTip) => chainTip.status !== 'active') as StaleTip[]),
        tap(() => { this.unavailable = false; }),
        catchError(() => {
          this.unavailable = true;
          return of([] as StaleTip[]);
        }),
      )),
    );

    this.seoService.setTitle($localize`:@@page.stale-chain-tips:Orphaned blocks`);
    this.seoService.setDescription($localize`:@@meta.description.stale-chain-tips:See the most recent stale chain tips on the Bitcoin${seoDescriptionNetwork(this.stateService.network)} network.`);
  }

  retry(): void {
    this.reload$.next();
  }

  /** The miner behind a shared pool when the block names one, else the pool. */
  minerName(block: BlockExtended): string {
    const pool = block.extras?.pool;
    return pool?.minerNames?.[1] || pool?.name || $localize`:@@chain-tips.unknown-miner:Unknown miner`;
  }

  trackByHash(_index: number, tip: StaleTip): string {
    return tip.stale?.id ?? String(tip.height);
  }
}
