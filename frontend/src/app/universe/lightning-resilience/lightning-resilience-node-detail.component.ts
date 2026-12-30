import { Component, Inject, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { LightningResilienceApiService } from './lightning-resilience.service';
import { LightningHeadComponent } from './lightning-health';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-lightning-resilience-node-detail',
  standalone: true,
  imports: [CommonModule, PageStateComponent, LightningHeadComponent],
  template: `
    <div class="container-xl py-4">
      <app-lightning-head title="Lightning node" i18n-title="@@mempool.jam-node.lightning-node"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="loadError" (retry)="load()"></app-page-state>
      <article *ngIf="node">
        <svg viewBox="0 0 160 120" aria-hidden="true"><path class="line" d="M80 60 24 24M80 60l56-36M80 60 18 78M80 60l62 18M80 60v50" /><g class="far"><circle cx="24" cy="24" r="9" /><circle cx="136" cy="24" r="9" /><circle cx="18" cy="78" r="9" /><circle cx="142" cy="78" r="9" /><circle cx="80" cy="110" r="9" /></g><circle class="me" cx="80" cy="60" r="26" /><path class="bolt" d="M84 42 69 64h9l-3 14 15-22h-9z" /></svg>
        <p class="count"><strong>{{ node.total_channels | number }}</strong> {{ node.total_channels === 1 ? shared.one : shared.many }}</p>
        <p class="key">{{ node.node_public_key }}</p>
        <button type="button" class="btn btn-outline-primary" (click)="copy()"><span aria-live="polite">{{ copied ? say.copied : say.copyKey }}</span></button>
        <ul *ngIf="known.length"><li *ngFor="let item of known" [class.off]="!item[1]">{{ item[0] }}: {{ item[1] ? shared.on : shared.off }}</li></ul>
      </article>
    </div>
  `,
  styles: [`
    article { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 12px; padding: 32px 16px; text-align: center; }
    svg { max-width: 260px; width: 100%; }
    .line { stroke: var(--u-border-strong); stroke-width: 3; }
    .far circle { fill: var(--u-surface-inset); stroke: var(--u-text-muted); stroke-width: 2; }
    .me { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 3; }
    .bolt { fill: var(--u-brand); }
    p { margin: 0; }
    .count { font-size: 1.2rem; }
    .count strong { font-size: 2rem; }
    .key { color: var(--u-text-secondary); overflow-wrap: anywhere; }
    .btn { min-height: 44px; min-width: 120px; }
    ul { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    li { background: var(--u-state-proven-surface); border-radius: 999px; padding: 6px 14px; }
    li.off { background: var(--u-surface-inset); }
  `],
})
export class LightningResilienceNodeDetailComponent implements OnInit, OnDestroy {
  readonly shared = {
    one: $localize`:@@mempool.jam-node.one:channel with our node`,
    many: $localize`:@@mempool.jam-node.many:channels with our node`,
    on: $localize`:@@mempool.jam-node.on:on`,
    off: $localize`:@@mempool.jam-node.off:off`,
  };
  /** Words the page switches between. */
  readonly say = {
    copied: $localize`:@@mempool.common.copied:Copied`,
    copyKey: $localize`:@@mempool.jam-node.copy-key:Copy key`,
  };
  node: any = null;
  loadError: string | null = null;
  loading = false;
  copied = false;
  private subscription?: Subscription;
  constructor(@Inject(ActivatedRoute) private route: ActivatedRoute, @Inject(LightningResilienceApiService) private api: LightningResilienceApiService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.subscription?.unsubscribe();
    this.subscription = this.route.paramMap.pipe(switchMap(params => {
      const id = params.get('publicKey');
      return id ? this.api.watch$<any>(() => this.api.getNode$(id), null) : of({ value: null, error: $localize`:@@mempool.jam-node.node-not-found:Node not found.`, loading: false });
    })).subscribe(state => { this.node = state.value; this.loadError = state.error; this.loading = state.loading; this.cdr.markForCheck(); });
  }
  /** Only what was measured. */
  get known(): [string, boolean][] {
    const all: [string, unknown][] = [[$localize`:@@mempool.jam-node.circuit-breaker:Circuit breaker`, this.node?.active_circuit_breaker], [$localize`:@@mempool.jam-node.messages:Messages`, this.node?.onion_message_support]];
    return all.filter((item): item is [string, boolean] => typeof item[1] === 'boolean');
  }
  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.node.node_public_key); this.copied = true; this.cdr.markForCheck(); } catch { /* The key stays on the page to select. */ }
  }
  ngOnDestroy(): void { this.subscription?.unsubscribe(); }
}
