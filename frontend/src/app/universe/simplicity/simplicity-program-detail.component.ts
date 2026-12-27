import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest, startWith, switchMap, map, catchError, of } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SimplicityApiService, SimplicityProgram } from './simplicity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SimplicityHeadComponent, SimplicityPictureComponent, SIMPLICITY_STYLES } from './simplicity-look';

@Component({
  selector: 'app-simplicity-program-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SimplicityHeadComponent, SimplicityPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head [heading]="program ? program.program_name || say.contract : say.contract"></app-simplicity-head>
      <p class="panel" *ngIf="loading" role="status" i18n="@@mempool.common.loading">Loading…</p>
      <section class="panel" *ngIf="error">
        <app-simplicity-picture kind="key"></app-simplicity-picture>
        <h2 i18n="@@mempool.sc-one.this-contract-is-not-here-yet">This contract is not here yet</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a>
      </section>

      <section class="panel" *ngIf="!loading && program">
        <img src="/resources/liquid-bitcoin.png" width="72" height="72" alt="">
        <h2 [class.good]="program.formal_verification_state === 'proof_checked'">{{ program.formal_verification_state === 'proof_checked' ? say.proofChecked : say.noProofYet }}</h2>
        <ul class="facts">
          <li><strong>{{ program.occurrences_count | number }}</strong><span i18n="@@mempool.sc-home.times-used">Times used</span></li>
          <li *ngIf="program.first_seen_height"><strong>{{ program.first_seen_height | number }}</strong><span i18n="@@mempool.sc-one.first-block">First block</span></li>
        </ul>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl>
            <dt>ID</dt><dd>{{ program.program_id }}</dd>
            <dt i18n="@@mempool.sc-one.commitment-root-cmr">Commitment root (CMR)</dt><dd>{{ program.cmr }}</dd>
            <dt i18n="@@mempool.sc-one.identity-root-imr">Identity root (IMR)</dt><dd>{{ program.imr }}</dd>
            <dt i18n="@@mempool.sc-one.annotated-root-amr">Annotated root (AMR)</dt><dd>{{ program.amr }}</dd>
            <dt i18n="@@mempool.sc-one.type">Type</dt><dd>{{ program.program_type }}</dd>
            <dt i18n="@@mempool.sc-one.most-it-can-cost">Most it can cost</dt><dd>{{ program.resource_bounds?.max_cost_weight == null ? say.notKnown : (program.resource_bounds.max_cost_weight | number) + ' WU' }}</dd>
            <dt i18n="@@mempool.sc-one.most-memory">Most memory</dt><dd>{{ program.resource_bounds?.max_memory_cells == null ? say.notKnown : (program.resource_bounds.max_memory_cells | number) + ' cells' }}</dd>
            <dt i18n="@@mempool.sc-one.built-in-functions-jets">Built-in functions (jets)</dt><dd>{{ program.jets.join(', ') || say.none }}</dd>
            <ng-container *ngIf="program.formal_verification_state === 'proof_checked' && program.provenance?.proof_system"><dt i18n="@@mempool.sc-one.kind-of-proof">Kind of proof</dt><dd>{{ program.provenance.proof_system }}</dd></ng-container>
          </dl>
        </details>
      </section>
    </div>
  `,
  styles: [SIMPLICITY_STYLES],
})
export class SimplicityProgramDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    contract: $localize`:@@mempool.sc-tx.contract:Contract`,
    proofChecked: $localize`:@@mempool.sc-one.proof-checked:Proof checked`,
    noProofYet: $localize`:@@mempool.sc-one.no-proof-yet:No proof yet`,
    notKnown: $localize`:@@mempool.dlc-event.not-known:Not known`,
    none: $localize`:@@mempool.sc-one.none:None`,
  };
  loading = true;
  error: string | null = null;
  program: SimplicityProgram | null = null;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private simplicityApi: SimplicityApiService,
    private cdr: ChangeDetectorRef,
    private state: StateService
  ) {}

  ngOnInit(): void {
    this.sub = combineLatest([this.route.paramMap, this.state.networkChanged$.pipe(startWith(this.state.network))]).pipe(switchMap(([params]) => {
      this.program = null; this.error = null; this.loading = true; this.cdr.markForCheck();
      const id = params.get('programId');
      if (!id || id.length > 256) { this.error = 'A program identity is required.'; return of(null); }
      return this.simplicityApi.getProgramById$(id).pipe(map(value => {
        if (value?.program_id !== id || !value.resource_bounds || !Array.isArray(value.jets)) throw Error('Mismatched program');
        return value;
      }), catchError(() => { this.error = 'Program index evidence is unavailable or does not match this identity.'; return of(null); }));
    })).subscribe(value => { this.program = value; this.loading = false; this.cdr.markForCheck(); });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
