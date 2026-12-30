import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { of, Subscription } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { SwapsApiService, SwapProvider } from './swaps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { BOLTZ, LOOP, SwapHeadComponent, SwapServicesComponent } from './swap-look';
import { providerFacts } from './swap-status';

@Component({
  selector: 'app-swaps-providers',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SwapHeadComponent, SwapServicesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    h2 { font-size: 1.35rem; font-weight: 700; margin: 32px 0 12px; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0; padding: 0; }
    li a { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: block; height: 100%; padding: 18px 16px; text-decoration: none; }
    li a:hover { border-color: var(--u-brand); }
    li a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    li b { font-size: 1.15rem; }
    dl { display: grid; gap: 4px 16px; grid-template-columns: auto 1fr; margin: 8px 0 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-weight: 600; margin: 0; text-align: right; }
  `],
  template: `
    <div class="container-xl py-4">
      <app-swap-head heading="Swap services" i18n-heading="@@mempool.swap-svc.swap-services"></app-swap-head>
      <app-swap-services [services]="known"></app-swap-services>
      <ng-container *ngIf="reported.length">
        <h2 i18n="@@mempool.swap-svc.fees-and-limits">Fees and limits</h2>
        <ul><li *ngFor="let p of reported"><a [routerLink]="[('/swaps/provider' | relativeUrl), p.provider_id]"><b>{{ p.name }}</b><dl><ng-container *ngFor="let fact of facts(p)"><dt>{{ fact[0] }}</dt><dd>{{ fact[1] }}</dd></ng-container></dl></a></li></ul>
      </ng-container>
    </div>
  `,
})
export class SwapsProvidersComponent implements OnInit, OnDestroy {
  readonly known = [BOLTZ, LOOP];
  readonly facts = providerFacts;
  get reported(): SwapProvider[] { return this.providers.filter(p => providerFacts(p).length); }
  public providers: SwapProvider[] = [];
  public loading = true;
  public error = '';
  private sub?: Subscription;

  constructor(private api: SwapsApiService, private cdr: ChangeDetectorRef) {}

  public ngOnInit(): void {
    this.sub = this.api.network$.pipe(switchMap(network => {
      this.providers = []; this.error = ''; this.loading = true;
      this.cdr.markForCheck();
      return this.api.getProviders$(network).pipe(catchError(err => {
        this.error = err.error?.error || 'Provider evidence service is unavailable.';
        return of(null);
      }));
    })).subscribe({
      next: (data) => {
        this.providers = data || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
