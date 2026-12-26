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
      <app-ark-head heading="Ark providers"></app-ark-head>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <section *ngIf="!loading && !loadError && !providers.length" class="panel"><app-ark-picture></app-ark-picture><div role="status"><h2>We do not list any provider yet</h2></div><a class="btn btn-primary" [routerLink]="'/ark/backups' | relativeUrl">Back up my coins</a></section>
      <ul *ngIf="!loading" class="list">
        <li *ngFor="let p of providers">
          <h2>{{ p.name }}</h2>
          <p [class.good]="p.observed_at && p.health_status === 'online'" [class.bad]="p.observed_at && p.health_status === 'offline'">{{ !p.observed_at ? 'Not checked' : health[p.health_status] || 'Not known' }}</p>
          <ul class="facts"><li><span>Wait to leave alone</span><span>{{ waits(p.exit_delay_blocks) }}</span></li><li><span>Signed by the provider</span><span>{{ p.signature_verified === true && p.signer_trusted === true ? 'Yes' : 'Not confirmed' }}</span></li></ul>
          <details><summary>Details</summary><dl class="more"><dt>ID</dt><dd>{{ p.provider_id }}</dd><dt>Network</dt><dd>{{ p.network }}</dd><dt>Format</dt><dd>{{ p.vpack_version || 'Not known' }}</dd></dl></details>
        </li>
      </ul>
    </div>
  `,
  styles: [ARK_STYLES, `
    .list { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); list-style: none; margin: 0; padding: 0; }
    .list > li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 10px; padding: 20px 16px; }
  `],
})
export class ArkProvidersComponent implements OnInit, OnDestroy {
  readonly waits = waits;
  readonly health: Record<string, string> = { online: 'Answers now', degraded: 'Answers slowly', offline: 'Does not answer' };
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
        if (!valid) { this.loading = false; this.loadError = 'Not available right now.'; this.cdr.markForCheck(); return; }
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
