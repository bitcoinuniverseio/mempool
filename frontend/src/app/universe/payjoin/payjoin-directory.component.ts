import { Component, Inject, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PayjoinApiService, PayjoinDirectory } from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';

@Component({
  selector: 'app-payjoin-directory',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-012] | D-FE-012B / DEF-BI-006 | C-FE-PAYJOIN-DIRECTORY.
   * The declared nullable ohttp_key_hash is dereferenced with .slice below.
   * 1. Guard the value and render an explicit unknown/unavailable key label;
   *    format a validated hash only when present. Preserve the actual error.
   * 2. Replace support badges with WP-BI-006's independently verified v1/v2
   *    capability states; do not treat HTTP reachability as protocol support.
   * 3. Add a real-template null-hash regression and rows for malformed/unknown/
   *    supported probe outcomes. The exact-source expression reproduction is
   *    in frontend-reproduce.mjs. PayjoinDirectory's WP-FE-012 comment contains
   *    contract references, test command, Signet acceptance and rollout details.
   */
  template: `
    <div class="container-xl relays-page">
      <h1 i18n="@@mempool.payjoin-relay.title">Payjoin relays</h1>
      <svg class="picture" viewBox="0 0 340 90" role="img" aria-label="A relay passes sealed messages between you and the shop." i18n-aria-label="@@mempool.payjoin-relay.picture"><rect x="20" y="10" width="42" height="70" rx="9" /><path d="M34 70h14" /><path class="hot" d="M76 45h46M218 45h46" /><rect class="hot fill" x="134" y="20" width="72" height="50" rx="8" /><path class="hot" d="m136 24 34 26 34-26" /><path d="M278 34h44v46h-44zM274 34l6-20h40l6 20M292 80V56h16v24" /></svg>
      <p class="lead-in" i18n="@@mempool.payjoin-relay.sealed">They pass sealed messages. They cannot read them.</p>
      <app-page-state [loading]="loading" [error]="error" (retry)="load()"></app-page-state>
      <section *ngIf="!loading && !error && !directories.length" class="none">
        <h2 i18n="@@mempool.payjoin-relay.none">We do not list any relay yet</h2>
        <p i18n="@@mempool.payjoin-relay.auto">Your wallet picks one for you.</p>
        <a class="btn btn-primary" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl" i18n="@@mempool.payjoin-relay.pick">Pick a Payjoin wallet</a>
      </section>
      <ul *ngIf="directories.length">
        <li *ngFor="let dir of directories" [class.on]="dir.latency_ms !== null">
          <h2>{{ host(dir.url) }}</h2>
          <p class="state">{{ answers(dir.latency_ms) }}</p>
          <dl><dt i18n="@@mempool.payjoin-relay.v2">New Payjoin (v2)</dt><dd>{{ can(dir.bip77_supported, dir.bip77_state) }}</dd><dt i18n="@@mempool.payjoin-relay.v1">First Payjoin (v1)</dt><dd>{{ can(dir.bip78_supported, dir.bip78_state) }}</dd><dt i18n="@@mempool.payjoin-relay.key">Key</dt><dd>{{ keyLabel(dir.ohttp_key_hash) }}</dd></dl>
        </li>
      </ul>
      <p class="back"><a [routerLink]="'/payments/payjoin' | relativeUrl" i18n="@@mempool.payjoin-relay.how">How Payjoin works</a></p>
    </div>
  `,
  styles: [`
    .relays-page { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(960px, 84.1143vw, 1296px); padding-bottom: 4rem; padding-top: 2rem; text-align: center; }
    h1 { font-weight: 700; margin: 0 0 1rem; }
    .picture { color: var(--u-text-secondary); fill: none; max-width: clamp(420px, 40vw, 588px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-brand-subtle); }
    .lead-in { font-size: 1.125rem; margin: .75rem 0 1.5rem; }
    ul { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0; padding: 0; text-align: left; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-lg); color: var(--u-text-primary); padding: 1.25rem 1rem; }
    h2 { font-size: 1.25rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    .state { align-items: center; display: flex; font-weight: 600; gap: .5rem; margin: .25rem 0 .75rem; }
    .state::before { background: var(--u-state-unavailable); border-radius: 50%; content: ''; height: 12px; width: 12px; }
    .on .state::before { background: var(--u-state-proven); }
    dl { display: grid; gap: .25rem 1rem; grid-template-columns: auto 1fr; margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0; overflow-wrap: anywhere; text-align: right; }
    .none { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 1rem; justify-items: center; margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(560px, 49.0667vw, 756px); padding: 1.5rem 1rem; }
    .none p { margin: 0; }
    .none .btn { align-items: center; display: inline-flex; min-height: 48px; }
    .back { margin: 1rem 0 0; }
    .back a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
  `],
})
export class PayjoinDirectoryComponent implements OnInit, OnDestroy {
  directories: PayjoinDirectory[] = [];
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  keyLabel(hash: string | null): string {
    return hash && /^[a-f0-9]{64}$/i.test(hash) ? hash.slice(0, 16) + '...' : $localize`:@@mempool.payjoin-relay.unknown:Not known`;
  }

  constructor(
    @Inject(PayjoinApiService) private api: PayjoinApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef
  ) {}

  host(url: string): string { try { return new URL(url).host; } catch { return url; } }

  /** Yes and No only when it was really tested. Answering at all is not proof. */
  can(works: boolean, state: PayjoinDirectory['bip77_state']): string {
    return works === true && state === 'supported' ? $localize`:@@mempool.payjoin-relay.yes:Yes` : state === 'unsupported' ? $localize`:@@mempool.payjoin-relay.no:No` : $localize`:@@mempool.payjoin-relay.unknown:Not known`;
  }

  answers(ms: number | null): string {
    return ms !== null ? $localize`:@@mempool.payjoin-relay.answers:Answers in ${ms}:time: ms` : $localize`:@@mempool.payjoin-relay.silent:Not reached`;
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub.unsubscribe();
    this.sub = new Subscription();
    this.loading = true;
    this.error = null;
    this.sub.add(
      this.api.getDirectories$().subscribe({
        next: data => {
          this.directories = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          // Nobody set up a relay list here. Asking again would never help, so the page says so instead.
          this.directories = [];
          this.error = sourceOff(err) ? null : $localize`:@@mempool.common.off:Not available right now.`;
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
