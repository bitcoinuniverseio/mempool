import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ArkVpackApiService, isVpackOverview, VpackOverview } from './ark-vpack.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { ARK_STYLES, ArkHeadComponent, ArkPictureComponent } from './ark-look';

@Component({
  selector: 'app-ark-vpack-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ArkHeadComponent, ArkPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Always keep a way out of Ark" i18n-heading="@@mempool.ark.way-out"></app-ark-head>
      <section class="panel">
        <app-ark-picture></app-ark-picture>
        <h2 i18n="@@mempool.ark.gone">Is your Ark provider gone?</h2>
        <a class="btn btn-primary" [routerLink]="'/ark/exit' | relativeUrl" i18n="@@mempool.ark.get">Get my bitcoin out</a>
        <p class="quiet" i18n="@@mempool.ark.before-expiry">Do it before your coins expire.</p>
      </section>
      <ul class="ways">
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.500" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><b i18n="@@mempool.ark.back-coins">Back up my coins</b><a class="btn btn-outline-primary" [routerLink]="'/ark/backups' | relativeUrl" i18n="@@mempool.ark.t-backup">Back up</a></li>
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.500" cy="10.500" r="6.500" /><path d="M15.500 15.500L21 21" /></svg><b i18n="@@mempool.ark.still">Is my coin still there?</b><a class="btn btn-outline-primary" [routerLink]="'/ark/vpack/verify' | relativeUrl" i18n="@@mempool.ark.t-check">Check a coin</a></li>
        <li><svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6.500" rx="7" ry="3" /><path d="M5 6.500v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V6.500M5 12v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V12" /></svg><b i18n="@@mempool.ark.cost">What does leaving cost?</b><a class="btn btn-outline-primary" [routerLink]="'/ark/exit/simulate' | relativeUrl" i18n="@@mempool.ark.see-cost">See the cost</a></li>
      </ul>
      <section class="panel">
        <h2 i18n="@@mempool.ark.works">Works with</h2>
        <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
        <ng-container *ngIf="!loading && overview">
          <ul class="wallets"><li *ngFor="let impl of overview.supported_implementations"><img *ngIf="impl.implementation_id === 'arkade'" src="/resources/universe/brands/arkade.png" width="56" height="56" alt=""><i *ngIf="impl.implementation_id !== 'arkade'" aria-hidden="true">{{ nameOf(impl).charAt(0) }}</i><b>{{ nameOf(impl) }}</b></li></ul>
          <p><a [routerLink]="'/ark/vpack/translate' | relativeUrl" i18n="@@mempool.ark.move-between">Move a backup between them</a></p>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><ng-container *ngFor="let impl of overview.supported_implementations"><dt>{{ impl.implementation_name }}</dt><dd>{{ impl.implementation_revision }}, reads {{ impl.supported_vpack_versions.join(', ') }}</dd></ng-container></dl><p><a [routerLink]="'/ark/providers' | relativeUrl" i18n="@@mempool.ark.providers">Ark providers</a></p></details>
        </ng-container>
      </section>
    </div>
  `,
  styles: [ARK_STYLES, `
    .ways { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); list-style: none; margin: 0 auto 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
    .ways li { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 12px; justify-items: center; padding: 20px 16px; text-align: center; }
    .ways svg { fill: none; height: 44px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.800; width: 44px; }
    .ways .btn { width: 100%; }
    .wallets { display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    .wallets li { display: grid; gap: 8px; justify-items: center; }
    .wallets img, .wallets i { border-radius: 14px; }
    .wallets i { align-items: center; background: var(--u-surface-inset); display: flex; font-size: 1.6rem; font-style: normal; font-weight: 700; height: 56px; justify-content: center; width: 56px; }
    p a { align-items: center; display: inline-flex; min-height: 44px; }
  `],
})
export class ArkVpackOverviewComponent implements OnInit, OnDestroy {
  nameOf(impl: { implementation_id: string; implementation_name: string }): string { return ({ arkade: 'Arkade', bark: 'Bark' } as Record<string, string>)[impl.implementation_id] ?? impl.implementation_name; }
  public overview: VpackOverview | null = null;
  public loading = true;
  private sub?: Subscription;
  private requestSub?: Subscription;

  public loadError: string | null = null;

  constructor(private api: ArkVpackApiService, private cdr: ChangeDetectorRef) {}

  public ngOnInit(): void {
    this.sub = this.api.networkChanges$.subscribe(() => {
      this.requestSub?.unsubscribe();
      this.overview = null;
      this.loading = true;
      this.loadError = null;
      this.cdr.markForCheck();
      this.load();
    });
  }

  private load(): void {
    this.requestSub = this.api.getOverview$().subscribe({
      next: (data) => {
        const valid = isVpackOverview(data);
        this.overview = valid ? data : null;
        this.loading = false;
        this.loadError = valid ? null : loadFailureMessage('malformed');
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.overview = null;
        this.loading = false;
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
        this.cdr.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.requestSub?.unsubscribe();
  }
}
