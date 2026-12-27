import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ArkVpackApiService } from './ark-vpack.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { ARK_STYLES, ArkHeadComponent, ArkPictureComponent, waits } from './ark-look';

@Component({
  selector: 'app-ark-providers',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ArkHeadComponent, ArkPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Ark providers" i18n-heading="@@mempool.ark.providers"></app-ark-head>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <section *ngIf="!loading && !loadError && !providers.length" class="panel"><app-ark-picture></app-ark-picture><div role="status"><h2 i18n="@@mempool.ark.no-provider">We do not list any provider yet</h2></div><a class="btn btn-primary" [routerLink]="'/ark/backups' | relativeUrl" i18n="@@mempool.ark.back-coins">Back up my coins</a></section>
      <ul *ngIf="!loading" class="list">
        <li *ngFor="let p of providers">
          <h2>{{ p.name }}</h2>
          <p [class.good]="p.observed_at && p.health_status === 'online'" [class.bad]="p.observed_at && p.health_status === 'offline'">{{ !p.observed_at ? say.unchecked : health[p.health_status] || say.unknown }}</p>
          <ul class="facts"><li><span i18n="@@mempool.ark.wait-alone">Wait to leave alone</span><span>{{ waits(p.exit_delay_blocks) }}</span></li><li><span i18n="@@mempool.ark.signed-provider">Signed by the provider</span><span>{{ p.signature_verified === true && p.signer_trusted === true ? say.yes : say.unconfirmed }}</span></li></ul>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt>ID</dt><dd>{{ p.provider_id }}</dd><dt i18n="@@mempool.ark.network">Network</dt><dd>{{ p.network }}</dd><dt i18n="@@mempool.ark.format">Format</dt><dd>{{ p.vpack_version || say.unknown }}</dd></dl></details>
        </li>
      </ul>
    </div>
  `,
  styles: [ARK_STYLES, `
    .list { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); list-style: none; margin: 0; padding: 0; }
    .list > li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 10px; padding: 20px 16px; }
    .list > li:only-child { grid-column: 1 / -1; justify-self: center; width: min(100%, 480px); }
  `],
})
export class ArkProvidersComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    unchecked: $localize`:@@mempool.ark.unchecked:Not checked`,
    yes: $localize`:@@mempool.ark.yes:Yes`,
    unconfirmed: $localize`:@@mempool.ark.unconfirmed:Not confirmed`,
    unknown: $localize`:@@mempool.ark.unknown:Not known`,
  };
  readonly waits = waits;
  readonly health: Record<string, string> = { online: $localize`:@@mempool.ark.answers:Answers now`, degraded: $localize`:@@mempool.ark.slowly:Answers slowly`, offline: $localize`:@@mempool.ark.silent:Does not answer` };
  public providers: any[] = [];
  public loading = true;
  private sub?: Subscription;
  private requestSub?: Subscription;

  public loadError: string | null = null;

  constructor(private api: ArkVpackApiService, private cdr: ChangeDetectorRef) {}

  public ngOnInit(): void {
    this.sub = this.api.networkChanges$.subscribe(() => {
      this.requestSub?.unsubscribe();
      this.providers = [];
      this.loading = true;
      this.loadError = null;
      this.cdr.markForCheck();
      this.load();
    });
  }

  private load(): void {
    this.requestSub = this.api.getProviders$().subscribe({
      next: (data) => {
        const valid = Array.isArray(data) && data.every(p => p && typeof p.provider_id === 'string' && typeof p.name === 'string' && typeof p.network === 'string');
        this.providers = valid ? data : [];
        if (!valid) { this.loading = false; this.loadError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); return; }
        this.loading = false;
        this.loadError = null;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.providers = [];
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
