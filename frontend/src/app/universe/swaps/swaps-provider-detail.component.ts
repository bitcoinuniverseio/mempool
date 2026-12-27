import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { combineLatest, of, Subscription } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { SwapsApiService, SwapProvider } from './swaps.service';
import { SwapHeadComponent } from './swap-look';
import { providerFacts } from './swap-status';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-provider-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SwapHeadComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    section { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
    h2 { font-size: 1.4rem; font-weight: 700; margin: 0; }
    dl { display: flex; flex-wrap: wrap; gap: 12px; margin: 0; }
    dl div { flex: 1 1 140px; background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 16px 8px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-size: 1.2rem; font-weight: 700; margin: 0; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; margin-top: 12px; min-height: 44px; }
    details p { margin: 0; overflow-wrap: anywhere; }
    .btn { align-items: center; display: inline-flex; margin-top: 16px; min-height: 48px; padding-inline: 24px; }
  `],
  template: `
    <div class="container-xl py-4">
      <app-swap-head [heading]="provider?.name || say.swapService"></app-swap-head>
      <app-page-state [loading]="loading"></app-page-state>
      <section *ngIf="error" role="status"><h2>{{ error }}</h2><a class="btn btn-primary" [routerLink]="'/swaps/providers' | relativeUrl" i18n="@@mempool.swap-one.see-all-services">See all services</a></section>
      <section *ngIf="provider as p">
        <dl><div *ngFor="let fact of facts(p)"><dt>{{ fact[0] }}</dt><dd>{{ fact[1] }}</dd></div></dl>
        <details *ngIf="p.identity_key"><summary i18n="@@mempool.swap-one.its-key-not-checked-by-us">Its key, not checked by us</summary><p>{{ p.identity_key }}</p></details>
      </section>
    </div>
  `,
})
export class SwapsProviderDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    swapService: $localize`:@@mempool.swap-one.swap-service:Swap service`,
  };
  public provider?: SwapProvider; public error = '';
  readonly facts = providerFacts;
  public loading = true;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: SwapsApiService,
    private cdr: ChangeDetectorRef
  ) {}

  public ngOnInit(): void {
    this.sub = combineLatest([this.route.paramMap, this.api.network$]).pipe(switchMap(([params, network]) => {
      this.provider = undefined; this.error = ''; this.loading = true;
      this.cdr.markForCheck();
      const id = params.get('providerId');
      if (!id) { this.error = $localize`:@@mempool.swap-one.no-provider-in-this-link:No provider in this link.`; return of(null); }
      return this.api.getProviderById$(id, network).pipe(catchError(err => {
        this.error = err?.status === 404 ? $localize`:@@mempool.swap-one.provider-not-found:Provider not found.` : $localize`:@@mempool.common.off:Not available right now.`;
        return of(null);
      }));
    })).subscribe(p => {
      this.provider = p || undefined; this.loading = false;
      this.cdr.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
