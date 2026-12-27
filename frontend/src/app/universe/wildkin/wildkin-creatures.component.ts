import { ChangeDetectionStrategy, Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, catchError, combineLatest, of, switchMap, startWith, Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { WildkinCreature } from '@app/universe/universe.types';
import { PageStateComponent } from '../page-state/page-state.component';
import { sourceOff } from '../page-state/source-off';
import { creatureSays, generationSays, WILDKIN_STYLES, WildkinHeadComponent, WildkinPictureComponent } from './wildkin-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface CreaturesViewModel {
  readonly kind: 'loading' | 'ready' | 'detail' | 'error';
  readonly creatures?: WildkinCreature[];
  readonly selected?: WildkinCreature;
  readonly message?: string;
  /** No source is connected, which is not a failed read. */
  readonly off?: boolean;
}

const failed = (error: unknown): Observable<CreaturesViewModel> =>
  of({ kind: 'error', off: sourceOff(error), message: loadFailureMessage(classifyLoadFailure(error)) });

@Component({
  selector: 'app-wildkin-creatures',
  templateUrl: './wildkin-creatures.component.html',
  styles: [WILDKIN_STYLES + '.large { font-size: 2.4rem; height: 104px; width: 104px; } h3 { font-size: 1.1rem; margin: 0; }'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, WildkinHeadComponent, WildkinPictureComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WildkinCreaturesComponent implements OnInit, OnDestroy {
  readonly off = $localize`:@@mempool.common.off:Not available right now.`;
  private request?: Subscription;
  private readonly state = new BehaviorSubject<CreaturesViewModel>({ kind: 'loading' });
  readonly vm$: Observable<CreaturesViewModel> = this.state.asObservable();

  constructor(
    private api: UniverseApiService,
    private route: ActivatedRoute,
    private seo: SeoService,
  ) {
    this.seo.setTitle('Wildkin creatures');
  }

  private readonly again = new BehaviorSubject<void>(undefined);
  retry(): void { this.again.next(); }
  readonly generation = generationSays; readonly says = creatureSays;

  ngOnInit(): void {
    this.request = combineLatest([this.route.paramMap, this.again]).pipe(
      switchMap(([params]) => {
        const id = params.get('id');
        if (id) {
          return this.api.getWildkinCreature$(id).pipe(
            switchMap((creature) => of<CreaturesViewModel>({ kind: 'detail', selected: creature })),
            catchError(failed),
            startWith<CreaturesViewModel>({ kind: 'loading' })
          );
        }
        return this.api.getWildkinCreatures$().pipe(
          switchMap((data) => of<CreaturesViewModel>({ kind: 'ready', creatures: data.creatures })),
          catchError(failed),
            startWith<CreaturesViewModel>({ kind: 'loading' })
        );
      })
    ).subscribe((vm) => this.state.next(vm));
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.state.complete(); }
}
