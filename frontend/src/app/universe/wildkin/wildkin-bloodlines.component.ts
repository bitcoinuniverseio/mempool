import { ChangeDetectionStrategy, Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, catchError, map, of, startWith, switchMap, Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { WildkinBraidCeremony } from '@app/universe/universe.types';
import { PageStateComponent } from '../page-state/page-state.component';
import { sourceOff } from '../page-state/source-off';
import { WILDKIN_STYLES, WildkinHeadComponent, WildkinPictureComponent } from './wildkin-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface BloodlinesViewModel {
  readonly kind: 'loading' | 'ready' | 'error';
  readonly braids?: WildkinBraidCeremony[];
  readonly message?: string;
  /** No source is connected, which is not a failed read. */
  readonly off?: boolean;
}

@Component({
  selector: 'app-wildkin-bloodlines',
  templateUrl: './wildkin-bloodlines.component.html',
  styles: [WILDKIN_STYLES + `
    .tree { display: grid; gap: 0 12px; grid-template-columns: 1fr 1fr; max-width: 440px; width: 100%; }
    .tree svg { grid-column: 1 / -1; height: 40px; width: 100%; }
    .tree path { fill: none; stroke: var(--u-border-strong); stroke-width: 3; vector-effect: non-scaling-stroke; }
    .tree .btn { min-width: 0; overflow-wrap: anywhere; white-space: normal; }
    .tree .child { grid-column: 1 / -1; justify-self: center; min-width: 50%; }
    .good { color: var(--u-state-proven); } .bad { color: var(--u-state-unavailable); }
  `],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, WildkinHeadComponent, WildkinPictureComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WildkinBloodlinesComponent implements OnInit, OnDestroy {
  readonly off = $localize`:@@mempool.common.off:Not available right now.`;
  private request?: Subscription;
  private readonly state = new BehaviorSubject<BloodlinesViewModel>({ kind: 'loading' });
  readonly vm$: Observable<BloodlinesViewModel> = this.state.asObservable();

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
  ) {
    this.seo.setTitle('Wildkin bloodlines');
  }

  braidVerdict(valid: unknown): string {
    return valid === true ? $localize`:@@mempool.wk-real.this-family-is-real:This family is real` : valid === false ? $localize`:@@mempool.wk-real.this-does-not-follow-the-rules:This does not follow the rules` : $localize`:@@mempool.payjoin-check.unchecked:Not checked`;
  }

  private readonly again = new BehaviorSubject<void>(undefined);
  retry(): void { this.again.next(); }

  ngOnInit(): void {
    // A braid history the source could not answer is an error with its
    // reason, not an empty history.
    this.request = this.again.pipe(switchMap(() => this.api.getWildkinBraids$().pipe(
      map((data): BloodlinesViewModel => ({ kind: 'ready', braids: data.braids })),
      catchError((error) => of<BloodlinesViewModel>({ kind: 'error', off: sourceOff(error), message: loadFailureMessage(classifyLoadFailure(error)) })),
      startWith<BloodlinesViewModel>({ kind: 'loading' }),
    ))).subscribe((vm) => this.state.next(vm));
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.state.complete(); }
}
