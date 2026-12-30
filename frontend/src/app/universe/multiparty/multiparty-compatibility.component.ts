import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { MultipartyApiService } from './multiparty.service';
import { SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-multiparty-compatibility',
  standalone: true,
  imports: [PageStateComponent, CommonModule, RouterModule, RelativeUrlPipe, SharedWalletHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Hardware wallets" i18n-heading="@@mempool.ms-devices.hardware-wallets"></app-shared-wallet-head>
      <app-page-state [loading]="loading"></app-page-state>
      <section *ngIf="error" class="panel" role="status">
        <svg viewBox="0 0 220 90" aria-hidden="true"><rect x="10" y="26" width="58" height="38" rx="8" /><path d="M20 36h28v18H20zM57 41v8" /><rect x="84" y="8" width="44" height="74" rx="8" /><path d="M93 18h26v26H93zM96 56h4m6 0h4m6 0h4M96 68h4m6 0h4m6 0h4" /><rect x="146" y="18" width="64" height="54" rx="8" /><path d="M156 28h44v24h-44zM172 62h12" /></svg>
        <h2>{{ untested ? say.noDeviceTestedYet : error }}</h2>
        <a *ngIf="untested" class="btn btn-primary" [routerLink]="'/tools/multiparty/bsms' | relativeUrl" i18n="@@mempool.ms-setup.set-up-a-shared-wallet">Set up a shared wallet</a>
        <button *ngIf="!untested" type="button" class="btn btn-primary" (click)="load()" i18n="@@mempool.ms-devices.check-again">Check again</button>
      </section>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    .panel { align-items: center; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
    svg { color: var(--u-text-muted); fill: none; height: 120px; max-width: 100%; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
  `],
})
export class MultipartyCompatibilityComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    noDeviceTestedYet: $localize`:@@mempool.ms-devices.no-device-tested-yet:No device tested yet`,
  };
  loading = false;
  error: string | null = null;
  /** The server answered, and has no test results. A lost connection says nothing about devices. */
  untested = false;

  private sub?: Subscription;

  constructor(
    private multipartyApi: MultipartyApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.untested = false;
    this.sub = this.multipartyApi.getCompatibility$().subscribe({
      next: () => {
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.untested = error?.error?.stage === 'unavailable-signing-source';
        this.error = loadFailureMessage(classifyLoadFailure(error));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
