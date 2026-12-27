import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, catchError, map, of, startWith, switchMap, Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { WildkinStatusSummary } from '@app/universe/universe.types';
import { PageStateComponent } from '../page-state/page-state.component';
import { sourceOff } from '../page-state/source-off';
import { generationSays, WILDKIN_STYLES, WildkinHeadComponent, WildkinPictureComponent } from './wildkin-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface WildkinViewModel {
  readonly kind: 'loading' | 'ready' | 'error';
  readonly status?: WildkinStatusSummary;
  readonly message?: string;
  /** No source is connected, which is not a failed read. */
  readonly off?: boolean;
}

@Component({
  selector: 'app-wildkin',
  templateUrl: './wildkin.component.html',
  styles: [WILDKIN_STYLES],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, WildkinHeadComponent, WildkinPictureComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WildkinComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    wildkinIsNotLoadingRightNow: $localize`:@@mempool.wk-home.wildkin-is-not-loading-right-now:Wildkin is not loading right now.`,
  };
  private readonly state = new BehaviorSubject<WildkinViewModel>({ kind: 'loading' });
  readonly vm$: Observable<WildkinViewModel> = this.state.asObservable();

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
  ) {
    this.seo.setTitle('Wildkin');
  }

  private request?: Subscription;
  private readonly again = new BehaviorSubject<void>(undefined);
  retry(): void { this.again.next(); }
  readonly generation = generationSays;

  ngOnInit(): void {
    this.request = this.again.pipe(switchMap(() => this.api.getWildkinStatus$().pipe(
      map((status): WildkinViewModel => ({ kind: 'ready', status })),
      catchError((error) => of<WildkinViewModel>({ kind: 'error', off: sourceOff(error), message: loadFailureMessage(classifyLoadFailure(error)) })),
      startWith<WildkinViewModel>({ kind: 'loading' }),
    ))).subscribe((vm) => this.state.next(vm));
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.state.complete(); }
}
