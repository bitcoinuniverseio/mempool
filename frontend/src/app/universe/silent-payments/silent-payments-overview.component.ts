import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { EMPTY, Subscription } from 'rxjs';
import { catchError, distinctUntilChanged, startWith, switchMap } from 'rxjs/operators';
import { SilentPaymentsApiService, SilentPaymentCoverageOverview } from './silent-payments.service';
import { SilentPictureComponent } from './silent-picture.component';

@Component({
  selector: 'app-silent-payments-overview',
  standalone: true,
  imports: [CommonModule, RouterModule, SilentPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <h1 i18n="@@mempool.silent.title">Silent payments</h1>
      <app-silent-picture />

      <nav aria-label="Silent payment tools" i18n-aria-label="@@mempool.silent.tools">
        <a [routerLink]="api.path('/payments/silent/address')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.500 3 8 7 10 4-2 7-5.500 7-10V6zM9 12l2 2 4-4.500" /></svg><strong i18n="@@mempool.silent.can-i">Can I pay this address?</strong><span i18n="@@mempool.silent.can-i2">Catches typos before you pay.</span></a>
        <a [routerLink]="api.path('/payments/silent/scan')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 16l5 5M10.500 18a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15z" /></svg><strong i18n="@@mempool.silent.find">Find my payments</strong><span i18n="@@mempool.silent.find2">Your key stays on this device.</span></a>
        <a [routerLink]="api.path('/payments/silent/psbt')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h4" /></svg><strong i18n="@@mempool.silent.before-sign">Check before you sign</strong><span i18n="@@mempool.silent.sign2">Is it a silent payment?</span></a>
      </nav>

      <p class="reach" *ngIf="!loading && overview?.latest_indexed_height as latest"><a [routerLink]="api.path('/payments/silent/coverage')"><ng-container i18n="@@mempool.silent.search-to">Searchable up to block {{ latest | number }}</ng-container><ng-container *ngIf="overview.last_updated">, {{ overview.last_updated | date: 'longDate' }}</ng-container></a></p>

      <section *ngIf="!loading && overview?.support_claims?.length">
        <h2 i18n="@@mempool.silent.wallets">Wallets</h2>
        <ul><li *ngFor="let claim of overview.support_claims"><strong>{{ claim.name }}</strong><span>{{ claim.send_supported ? words.sends : words.sendsNot }}</span><span>{{ claim.receive_supported ? words.gets : words.getsNot }}</span><a [href]="claim.evidence_url" target="_blank" rel="noopener noreferrer"><span i18n="@@mempool.silent.source">Source</span><span class="visually-hidden"> {{ claim.name }}</span></a></li></ul>
      </section>
    </div>
  `,
  styles: [`
    .silent { max-width: 960px; padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0; text-align: center; }
    h2 { font-size: 1.375rem; font-weight: 700; }
    nav { display: grid; gap: 1rem; margin: 2rem 0 1rem; }
    nav a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); column-gap: 1rem; display: grid; grid-template-columns: 48px 1fr; padding: 1.25rem; text-decoration: none; }
    nav a:hover { border-color: var(--u-brand); }
    nav svg { fill: none; grid-row: span 2; height: 48px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 48px; }
    nav strong { font-size: 1.25rem; }
    @media (min-width: 992px) { nav { grid-template-columns: repeat(3, 1fr); } nav a { align-content: start; grid-template-columns: 1fr; justify-items: center; row-gap: .5rem; text-align: center; } nav svg { grid-row: auto; } }
    .reach { margin: 0; text-align: center; }
    .reach a, li a { align-items: center; color: var(--u-text-primary); display: inline-flex; min-height: 44px; text-decoration: underline; }
    ul { display: grid; gap: .5rem; list-style: none; margin: 0; padding: 0; }
    li { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); display: flex; flex-wrap: wrap; gap: .25rem 1.5rem; padding: .5rem 1rem; }
    li strong { flex: 1 1 10rem; }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class SilentPaymentsOverviewComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    sends: $localize`:@@mempool.silent.sends:Sends`,
    sendsNot: $localize`:@@mempool.silent.sends-not:Cannot send`,
    gets: $localize`:@@mempool.silent.gets:Receives`,
    getsNot: $localize`:@@mempool.silent.gets-not:Cannot receive`,
  };
  overview: SilentPaymentCoverageOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    public api: SilentPaymentsApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.networkChanges$.pipe(startWith(this.api.network), distinctUntilChanged(), switchMap(() => {
        this.loading = true; this.overview = null; this.error = null;
        return this.api.getCoverage$().pipe(catchError(err => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false; this.cd.markForCheck(); return EMPTY;
        }));
      })).subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
