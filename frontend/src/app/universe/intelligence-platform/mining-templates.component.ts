import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Inject, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, combineLatest, map, of, take, timeout } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { LiveNextBlock, liveNextBlock } from './live-next-block';
import { atomicToDisplay } from '../portfolio/shared/exact';
import { BlockFrame, BlockRun, framesOf, runsOf } from './mining-template-frames';
import { capturedTemplateContext, observedUtc, sameTemplateContext, templateWeight, validTemplateContext } from './mining-template-observation';

const OVERVIEW_WAIT_MS = 60_000;
/** The node is asked again well within this time. */
const LIVE_FOR_MS = 10 * 60_000;
const COMPARE_WAIT_MS = 30_000;

@Component({
  selector: 'app-mining-templates',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="nb-head">
        <h1 i18n="@@mempool.next-block.title">Next block</h1>
        <button type="button" class="nb-refresh" aria-label="Refresh" i18n-aria-label="@@mempool.common.refresh" [disabled]="loadingOverview" (click)="refresh()">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" /></svg>
        </button>
      </header>

      <!-- The live feed knows the next block at once. The history behind it can take a while. -->
      <section class="nb-card" *ngIf="!frame && live as now">
        <div class="nb-now">
          <div class="nb-block" [class.alt]="now.height !== null && now.height % 2" aria-hidden="true"><i [style.height.%]="now.full"></i><img src="/resources/bitcoin-logo.png" alt="" width="56" height="56"></div>
          <div class="nb-facts">
            <p class="nb-when"><span class="nb-dot on" aria-hidden="true"></span>{{ say.live }}</p>
            <h2 *ngIf="now.height !== null" i18n="@@mempool.next-block.height">Block {{ now.height | number }}</h2>
            <p class="nb-fees">{{ formatFees(now.fees) }} <small i18n="@@mempool.next-block.in-fees">in fees</small></p>
            <p class="nb-more"><span i18n="@@mempool.next-block.txs"><b>{{ now.txs | number }}</b> payments</span><span i18n="@@mempool.next-block.full"><b>{{ now.full }}%</b> full</span></p>
            <p class="nb-more" i18n="@@mempool.next-block.decides">Our best guess. The miner decides.</p>
          </div>
        </div>
        <p class="nb-hint" *ngIf="loadingOverview" role="status" i18n="@@mempool.next-block.hours">Loading the last hours…</p>
      </section>
      <div class="nb-card nb-wait" *ngIf="!overview && loadingOverview && !live" role="status"><span><span i18n="@@mempool.next-block.loading">Loading the next block…</span><br><small i18n="@@mempool.next-block.wait">This can take half a minute.</small></span></div>
      <div *ngIf="overviewError && !live" role="alert" class="nb-card nb-wait">{{ overviewError }}</div>

      <section class="nb-card" *ngIf="frame as f">
        <div class="nb-now">
          <div class="nb-block" [class.alt]="f.height % 2" aria-hidden="true"><i [style.height.%]="f.full ?? 0"></i><img src="/resources/bitcoin-logo.png" alt="" width="56" height="56"></div>
          <div class="nb-facts">
            <p class="nb-when"><span class="nb-dot" [class.on]="frameLive" aria-hidden="true"></span>{{ picked === frames.length - 1 ? (frameLive ? say.live : say.last) + ', ' : '' }}{{ ago(f.seen) }}</p>
            <h2 i18n="@@mempool.next-block.height">Block {{ f.height | number }}</h2>
            <p class="nb-fees">{{ formatFees(f.fees) }} <small i18n="@@mempool.next-block.in-fees">in fees</small></p>
            <p class="nb-more"><span i18n="@@mempool.next-block.txs"><b>{{ f.txs | number }}</b> payments</span><span *ngIf="f.full !== null" i18n="@@mempool.next-block.full"><b>{{ f.full }}%</b> full</span></p>
            <p *ngIf="estimated" class="nb-more" i18n="@@mempool.next-block.decides">Our best guess. The miner decides.</p>
          </div>
        </div>

        <div class="nb-pick" *ngIf="chartSources.length > 1" role="group" aria-label="Source" i18n-aria-label="@@mempool.next-block.source">
          <button type="button" *ngFor="let s of chartSources" [attr.aria-pressed]="s.source_id === chartSource" (click)="showSource(s.source_id)">{{ s.source_type === 'core_gbt' ? say.core : say.guess }}</button>
        </div>

        <div class="nb-chart" *ngIf="frames.length > 1" [style.--n]="frames.length">
          <h3 id="nb-chart-title" i18n="@@mempool.next-block.build">Watch the fees build up</h3>
          <div class="nb-bars">
            <i *ngFor="let bar of frames; let n = index" aria-hidden="true" [class.alt]="bar.height % 2" [class.on]="n === picked" [style.height.%]="bar.bar"></i>
            <input type="range" min="0" [max]="frames.length - 1" step="1" [value]="picked" (input)="pick($event)" aria-labelledby="nb-chart-title"
              [attr.aria-valuetext]="ago(f.seen) + ', block ' + f.height + ', ' + formatFees(f.fees)">
          </div>
          <div class="nb-runs" aria-hidden="true"><span *ngFor="let run of runs; let last = last" [style.flex-grow]="run.count" [class.alt]="run.height % 2">{{ run.count * (last ? 8 : 5) >= frames.length ? (run.height | number) : '' }}</span></div>
          <p class="nb-hint" i18n="@@mempool.next-block.slide">Slide to go back in time. Fees drop when a block is found.</p>
        </div>
      </section>
      <div class="nb-card nb-wait" *ngIf="overview && !frame && !live" i18n="@@mempool.next-block.none">No next block to show yet.</div>

      <details class="nb-fold" *ngIf="overview"><summary i18n="@@mempool.next-block.moments">Compare two moments</summary>
        <ng-container *ngTemplateOutlet="compare"></ng-container>
      </details>
      <details class="nb-fold" *ngIf="overview"><summary i18n="@@mempool.next-block.numbers">All numbers</summary>
        <ng-container *ngTemplateOutlet="numbers"></ng-container>
      </details>
      <details class="nb-fold" *ngIf="overview"><summary><span i18n="@@mempool.next-block.sources">Sources</span>&ngsp;<span class="badge" [ngClass]="activeSourceCount > 0 ? 'badge-success' : 'badge-secondary'" i18n="@@mempool.tmpl.n-of-n-live">{{ activeSourceCount }} of {{ overview.sources.length }} live</span></summary>
      <p>Network: {{ network }}.</p>
      <p class="text-break" *ngIf="overview.current_observation_context as context">Observed genesis: {{ context.genesis_hash }}; block one: {{ context.block_one_hash }}; checkpoint: {{ context.checkpoint.height }} / {{ context.checkpoint.block_hash }}. Signet challenge: {{ context.signet_challenge || txt.notApplicable }}.</p>
      <p *ngIf="!overview.current_observation_context" i18n="@@mempool.next-block.chain-off">Chain details are not available right now.</p>
      <!-- Sources Status Grid -->
      <section *ngIf="overview?.sources" class="row g-3 mb-4">
        <div *ngFor="let source of overview.sources" class="col-md-4">
          <div class="card p-3 bg-dark-subtle h-100">
            <div class="d-flex justify-content-between">
              <span class="badge badge-primary">{{ source.source_type === 'core_gbt' ? say.core : say.guess }}</span>
              <span class="badge" [ngClass]="{ 'badge-success': source.status === 'active', 'badge-warning': source.status === 'degraded', 'badge-danger': source.status === 'offline', 'badge-secondary': source.status === 'not_collected' }">{{ source.status === 'active' ? txt.live : source.status === 'degraded' ? txt.limited : stopped(source) ? (source.last_template_at ? txt.paused : txt.off) : txt.starting }}</span>
            </div>
            <h5 class="mt-2 mb-1">{{ source.name }}</h5>
            <div *ngIf="source.software_version && source.software_version !== 'unknown until first template'" class="small text-muted mt-2">{{ source.software_version }}</div>
            <div class="small text-muted" [attr.title]="source.last_template_at || null">{{ source.last_template_at ? updated(ago(source.last_template_at)) : stopped(source) ? txt.error : txt.notCollectedYet }}</div>
            <p *ngIf="source.last_error && source.last_template_at" class="small text-muted" i18n="@@mempool.next-block.no-recent">No recent template.</p>
          </div>
        </div>
      </section>
      </details>

      <ng-template #compare>
          <div class="tmpl-pick"><div><label for="templateA" class="form-label" i18n="@@mempool.next-block.moment-a">Moment A</label><select id="templateA" class="form-select" [(ngModel)]="selectedTemplateA" (ngModelChange)="invalidateDiff()"><option *ngFor="let t of overview.latest_templates" [value]="t.template_id">{{ moment(clock(t.observed_at_utc), t.height, t.source_type) }}</option></select></div>
          <div><label for="templateB" class="form-label" i18n="@@mempool.next-block.moment-b">Moment B</label><select id="templateB" class="form-select" [(ngModel)]="selectedTemplateB" (ngModelChange)="invalidateDiff()"><option *ngFor="let t of overview.latest_templates" [value]="t.template_id">{{ moment(clock(t.observed_at_utc), t.height, t.source_type) }}</option></select></div></div>
          <button type="button" class="btn btn-primary mt-3 mb-3" [disabled]="loadingDiff || overview.latest_templates.length < 2" (click)="compareActiveTemplates()">{{ loadingDiff ? say.busy : say.compare }}</button>
          <p *ngIf="diffError" role="alert">{{ diffError }}</p>
          <ng-container *ngTemplateOutlet="differences"></ng-container>
      </ng-template>

      <ng-template #numbers>
        <p i18n="@@mempool.tmpl.newest-n-of-n">Newest {{ overview.latest_templates.length }} of {{ overview.candidate_templates_count }}.</p>
        <div class="table-responsive" tabindex="0" role="region" aria-label="Collected mining templates" i18n-aria-label="@@mempool.tmpl.collected-mining-templates">
          <table class="table table-hover mb-0">
            <thead>
              <tr>
                <th i18n="@@mempool.next-block.source">Source</th>
                <th class="col-wide" i18n="@@universe.docs.api-block">Block</th>
                <th class="col-count"><span class="d-none d-sm-inline" i18n="@@universe.graphs.line-count">Transactions</span><span class="d-sm-none" i18n="@@mempool.tmpl.txs">Txs</span></th>
                <th class="col-wide" i18n="@@13f5a75f3e01e5924e45052d2f336eda8bac37e8">Weight</th>
                <th i18n="@@universe.graphs.line-fees">Fees</th>
                <th i18n="@@mempool.offer.seen">Seen</th>
                <th><span class="visually-hidden" i18n="@@mempool.common.details">Details</span></th>
              </tr>
            </thead>
            <tbody>
              <ng-container *ngFor="let tmpl of overview.latest_templates">
              <tr>
                <td class="fw-semibold"><span class="d-none d-sm-inline">{{ tmpl.source_name }}</span><span class="d-sm-none" [attr.title]="tmpl.source_name">{{ tmpl.source_type === 'core_gbt' ? 'Core' : say.guessShort }}</span></td>
                <td class="col-wide">{{ tmpl.height | number }}</td>
                <td class="col-count">{{ tmpl.tx_count | number }}</td>
                <td class="col-wide">{{ formatWeight(tmpl.total_weight, tmpl.estimated_weight, tmpl.weight_basis) }}</td>
                <td>{{ formatFees(tmpl.total_fees_sats) }}</td>
                <td class="text-nowrap" [attr.title]="tmpl.observed_at_utc">{{ ago(tmpl.observed_at_utc) }}</td>
                <td class="tmpl-more">
                  <button type="button" [attr.aria-expanded]="opened === tmpl.template_id" [attr.aria-controls]="opened === tmpl.template_id ? 'template-facts' : null" [attr.aria-label]="'More, ' + clock(tmpl.observed_at_utc)" (click)="opened = opened === tmpl.template_id ? '' : tmpl.template_id"><span class="d-none d-sm-inline" i18n="@@mempool.vault-test.more">More</span><span class="d-sm-none" aria-hidden="true">•••</span></button>
                </td>
              </tr>
              <tr *ngIf="opened === tmpl.template_id" id="template-facts">
                <td colspan="7">
                <dl class="tmpl-facts small mb-0">
                  <dt i18n="@@mempool.tmpl.template">Template</dt><dd class="font-monospace text-break">{{ tmpl.template_id }}</dd>
                  <dt i18n="@@universe.docs.api-block">Block</dt><dd>{{ tmpl.height | number }}</dd>
                  <dt i18n="@@universe.graphs.line-count">Transactions</dt><dd>{{ tmpl.tx_count | number }}</dd>
                  <dt i18n="@@13f5a75f3e01e5924e45052d2f336eda8bac37e8">Weight</dt><dd>{{ formatWeight(tmpl.total_weight, tmpl.estimated_weight, tmpl.weight_basis) }}</dd>
                  <ng-container *ngIf="tmpl.txids.length"><dt i18n="@@mempool.tmpl.listed">Listed</dt><dd i18n="@@mempool.tmpl.n-of-n">{{ tmpl.txids.length | number }} of {{ tmpl.tx_count | number }}</dd></ng-container>
                  <dt i18n="@@mempool.node-safe.print">Fingerprint</dt><dd class="font-monospace text-break">{{ tmpl.fingerprint_hash | slice:0:16 }}…</dd>
                  <dt i18n="@@mempool.doge-lab.parent-block">Parent block</dt><dd class="font-monospace text-break">{{ tmpl.prev_block_hash }}</dd>
                  <dt i18n="@@mempool.tmpl.seen-utc">Seen (UTC)</dt><dd>{{ tmpl.observed_at_utc }}</dd>
                  <dt i18n="@@mempool.next-block.source">Source</dt><dd>{{ tmpl.observation_context?.provenance || txt.sourceNotReported }}</dd>
                  <ng-container *ngIf="tmpl.source_type === 'mempool_projection'"><dt>Core template input</dt><dd>{{ tmpl.observation_context?.input_core_template_id || txt.notReported }}</dd></ng-container>
                </dl>
                </td>
              </tr>
              </ng-container>
            </tbody>
          </table>
        </div>
      </ng-template>

      <ng-template #differences>
      <section class="card mb-4" *ngIf="activeDiff">
        <div class="card-body">
          <div class="row text-center g-3 mb-3">
            <div class="col-md-4">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted" i18n="@@mempool.next-block.both">In both</div>
                <div class="h3 my-1 text-primary">{{ (activeDiff.similarity_score * 100).toFixed(1) }}%</div>
                <div class="small text-muted" i18n="@@mempool.next-block.of-payments">of the payments</div>
                <p *ngIf="diffMembershipPartial" i18n="@@mempool.next-block.partial">Only part of each template could be checked here.</p>
              </div>
            </div>
            <div class="col-md-4">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted" i18n="@@mempool.next-block.fee-diff">Fee difference</div>
                <div class="h3 my-1">{{ activeDiff.fee_delta_sats === null ? txt.unknown : (activeDiff.fee_delta_sats | number) + ' sats' }}</div>
                <div class="small text-muted" i18n="@@mempool.next-block.b-a">B minus A</div>
              </div>
            </div>
            <div class="col-md-4" *ngIf="activeDiff.weight_delta !== null">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted" i18n="@@mempool.next-block.weight-diff">Weight difference</div>
                <div class="h3 my-1">{{ (activeDiff.weight_delta | number) + ' WU' }}</div>
                <div class="small text-muted" i18n="@@mempool.next-block.b-a">B minus A</div>
              </div>
            </div>
          </div>
          <p class="mb-0" *ngIf="activeDiff.comparison_context !== 'same-observed-context'" i18n="@@mempool.next-block.chains">These may come from different chains, so the fees cannot be compared.</p>
        </div>
      </section>
      </ng-template>
    </div>
  `,
  styles: [`
    @media (max-width: 575.98px) { .col-wide { display: none; } .table > :not(caption) > * > * { padding-inline: 0.4rem; } }
    @media (max-width: 359.98px) { .col-count { display: none; } }
    .tmpl-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: var(--u-space-3); }
    .tmpl-pick label { display: block; }
    .tmpl-pick select { min-height: 2.75rem; width: 100%; }
    .tmpl-more { padding-block: 0 !important; text-align: right; vertical-align: middle; }
    .tmpl-more button { background: none; border: 0; color: inherit; font-size: var(--u-text-sm); min-height: 2.75rem; min-width: 2.75rem; padding: 0; text-decoration: underline; text-underline-offset: 3px; }
    .tmpl-more button:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: -2px; }
    .tmpl-facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.15rem var(--u-space-3); }
    .tmpl-facts dt { font-weight: 600; color: var(--u-text-secondary); }
    .tmpl-facts dd { margin: 0; overflow-wrap: anywhere; }
    .intelligence-page { padding-top: 2rem; padding-bottom: 4rem; }
    .nb-head { align-items: center; display: flex; gap: var(--u-space-3); justify-content: space-between; margin-bottom: var(--u-space-4); }
    .nb-head h1 { margin: 0; }
    .nb-refresh { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: 50%; color: var(--u-text-primary); display: grid; height: 2.75rem; place-items: center; width: 2.75rem; }
    .nb-refresh svg { fill: none; height: 1.25rem; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 1.25rem; }
    .nb-card { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); margin-bottom: var(--u-space-4); padding: var(--u-space-5); }
    .nb-wait { color: var(--u-text-secondary); display: grid; min-height: 12rem; place-items: center; text-align: center; }
    .nb-now { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-5); }
    .nb-block { background: var(--u-surface-sunken); border: 2px solid var(--u-chart-1); border-radius: var(--u-radius-lg); display: grid; flex: 0 0 auto; height: 9rem; overflow: hidden; place-items: center; position: relative; width: 9rem; }
    .nb-block i { background: var(--u-chart-1); bottom: 0; left: 0; opacity: 0.35; position: absolute; right: 0; transition: height 200ms ease; }
    .nb-block.alt { border-color: var(--u-chart-2); }
    .nb-block.alt i { background: var(--u-chart-2); }
    .nb-block img { position: relative; }
    .nb-facts { flex: 1 1 12rem; min-width: 0; }
    .nb-facts p, .nb-facts h2 { margin: 0; }
    .nb-facts h2 { font-size: 1.25rem; }
    .nb-when { align-items: center; color: var(--u-text-secondary); display: flex; gap: var(--u-space-2); }
    .nb-dot { border: 2px solid var(--u-text-secondary); border-radius: 50%; height: 0.7rem; width: 0.7rem; }
    .nb-dot.on { background: var(--success); border-color: var(--success); }
    .nb-fees { font-size: clamp(1.5rem, 6vw, 2.25rem); font-weight: 700; line-height: 1.3; }
    .nb-fees small { color: var(--u-text-secondary); font-size: 1rem; font-weight: 400; white-space: nowrap; }
    .nb-more { color: var(--u-text-secondary); display: flex; flex-wrap: wrap; gap: 0 var(--u-space-4); }
    .nb-more b { color: var(--u-text-primary); }
    .nb-pick { display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin-top: var(--u-space-4); }
    .nb-pick button { background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); min-height: 2.75rem; padding: 0 var(--u-space-4); }
    .nb-pick button[aria-pressed='true'] { border-color: var(--u-brand); box-shadow: inset 0 0 0 1px var(--u-brand); }
    .nb-chart { margin-top: var(--u-space-5); }
    .nb-chart h3 { font-size: 1rem; margin: 0 0 var(--u-space-3); }
    .nb-bars { align-items: flex-end; display: flex; height: 10rem; position: relative; }
    .nb-bars i { background: var(--u-chart-1); background-clip: content-box; border-radius: 6px 6px 0 0; flex: 1 1 0; opacity: 0.45; padding-inline: 1px; }
    .nb-bars i.alt { background-color: var(--u-chart-2); }
    .nb-bars i.on { box-shadow: inset 0 0 0 2px var(--u-text-primary); opacity: 1; }
    /* The slider covers the bars. Its thumb is one bar wide, so a tap lands on the bar under the finger. */
    .nb-bars input { appearance: none; background: transparent; cursor: ew-resize; height: 100%; inset: 0; margin: 0; opacity: 0; position: absolute; touch-action: pan-y; width: 100%; }
    .nb-bars input::-webkit-slider-thumb { appearance: none; height: 10rem; width: calc(100% / var(--n)); }
    .nb-bars input::-moz-range-thumb { border: 0; height: 10rem; width: calc(100% / var(--n)); }
    .nb-bars:focus-within { outline: 2px solid var(--u-focus-ring); outline-offset: 4px; }
    .nb-runs { display: flex; }
    .nb-runs span { border-top: 4px solid var(--u-chart-1); color: var(--u-text-secondary); display: flex; flex: 1 1 0; font-size: var(--u-text-sm); justify-content: center; min-width: 0; padding-top: var(--u-space-1); white-space: nowrap; }
    .nb-runs span:last-child { justify-content: flex-end; }
    .nb-runs span.alt { border-top-color: var(--u-chart-2); }
    .nb-hint { color: var(--u-text-secondary); font-size: var(--u-text-sm); margin: var(--u-space-2) 0 0; }
    .nb-fold { border-top: 1px solid var(--u-border); }
    .nb-fold > summary { cursor: pointer; font-weight: 600; min-height: 2.75rem; padding: 0.75rem 0; }
    @media (prefers-reduced-motion: reduce) { .nb-block i { transition: none; } }
    .badge {
      display: inline-block; padding: 0.35em 0.65em; font-size: 0.75em;
      font-weight: 700; line-height: 1; text-align: center; white-space: nowrap;
      vertical-align: baseline; border-radius: 0.25rem;
    }
    .badge-primary { background-color: var(--primary, #0d6efd); color: #fff; }
    .badge-success { background-color: var(--success, #198754); color: #fff; }
  `],
})
export class MiningTemplatesComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    notApplicable: $localize`:@@mempool.source.not-applicable:Not applicable`,
    live: $localize`:@@mempool.next-block.live:Live`,
    limited: $localize`:@@mempool.source.limited:Limited`,
    paused: $localize`:@@mempool.reached.paused:Paused`,
    off: $localize`:@@mempool.watch.off:Off`,
    starting: $localize`:@@mempool.source.starting:Starting`,
    error: $localize`:@@mempool.diagram.error:Not available right now.`,
    notCollectedYet: $localize`:@@mempool.source.not-collected-yet:Not collected yet`,
    sourceNotReported: $localize`:@@mempool.source.source-not-reported:Source not reported`,
    notReported: $localize`:@@mempool.time.not-reported:Not reported`,
    unknown: $localize`:@@mempool.common.unknown:Unknown`,
  };
  updated(ago: string): string { return $localize`:@@mempool.next-block.updated:Updated ${ago}:ago:`; }
  moment(time: string, height: number, type: string): string {
    const from = this.chartSources.length > 1 ? ', ' + (type === 'core_gbt' ? 'Core' : this.say.guessShort) : '';
    return $localize`:@@mempool.next-block.moment:${time}:time:, block ${height}:height:` + from;
  }
  overview: any = null;
  /** Words the template chooses between. */
  readonly say = { guessShort: $localize`:@@mempool.next-block.short:Estimate`, live: $localize`:@@mempool.next-block.live:Live`, last: $localize`:@@mempool.next-block.last:Last seen`, core: 'Bitcoin Core', guess: $localize`:@@mempool.next-block.guess:Mempool estimate`, busy: $localize`:@@mempool.next-block.busy:Comparing…`, compare: $localize`:@@mempool.next-block.compare:Compare` };
  loadingOverview = false;
  /** The template whose details are open, one at a time. */
  opened = '';
  overviewError: string | null = null;
  /** The queue of the network that was left. It must not be shown under the new one. */
  private left: unknown = null;
  private queue: unknown = null;
  /** What the live feed says the next block looks like, null while it is silent. */
  live: LiveNextBlock | null = null;

  /** The moments drawn in the chart, oldest first, and the one shown large. */
  frames: BlockFrame[] = [];
  runs: BlockRun[] = [];
  picked = 0;
  chartSource = '';

  activeDiff: any = null;
  loadingDiff = false;

  diffMembershipPartial = false;
  selectedTemplateA = ''; selectedTemplateB = ''; diffError: string | null = null;
  private overviewRead?: Subscription; private diffRead?: Subscription; private networkRead?: Subscription; private liveRead?: Subscription;
  private revision = 0; private destroyed = false;

  constructor(private api: IntelligenceApiService, private cdr: ChangeDetectorRef, @Optional() private state: StateService = null,
    @Optional() @Inject(WebsocketService) private feed: WebsocketService = null) {}
  get network(): string { return this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet'; }
  get activeSourceCount(): number { return this.overview?.sources?.filter((s: any) => s.status === 'active').length ?? 0; }
  get frame(): BlockFrame | null { return this.overview ? this.frames[this.picked] ?? null : null; }
  /** Only sources that have something to draw. */
  get chartSources(): any[] { return (this.overview?.sources ?? []).filter((s: any) => this.overview.latest_templates.some((t: any) => t.source_id === s.source_id)); }
  /** Gives nothing: it went offline, or the node refuses to be asked. Without a reason it has only not started yet. */
  stopped(source: any): boolean { return source.status === 'offline' || source.status === 'not_collected' && !!source.last_error; }
  /** Our own projection, not a template a miner could be given. */
  get estimated(): boolean { return this.overview?.sources.find((s: any) => s.source_id === this.chartSource)?.source_type === 'mempool_projection'; }
  /** The newest moment of a source that is still collecting. A source can stop without saying so, and a page can stay open, so an old moment is never live. */
  get frameLive(): boolean {
    const newest = this.picked === this.frames.length - 1 ? this.frames[this.picked] : undefined;
    return !!newest && Date.now() - Date.parse(newest.seen) < LIVE_FOR_MS && this.overview?.sources.find((s: any) => s.source_id === this.chartSource)?.status === 'active';
  }
  showSource(id: string): void {
    this.chartSource = id; this.frames = framesOf(this.overview.latest_templates, id); this.runs = runsOf(this.frames); this.picked = Math.max(0, this.frames.length - 1); this.cdr.markForCheck();
  }
  pick(event: Event): void { this.picked = Math.min(this.frames.length - 1, Math.max(0, Number((event.target as HTMLInputElement).value) || 0)); }

  /** "3 min ago" reads faster than an ISO stamp; the full time stays in the title and details. */
  ago(value: string | null | undefined, now = Date.now()): string {
    const at = Date.parse(String(value || ''));
    if (!Number.isFinite(at)) { return 'Not reported'; }
    const s = Math.max(0, Math.round((now - at) / 1000));
    if (s < 60) { return $localize`:@@mempool.next-block.just-now:just now`; }
    if (s < 3600) { return $localize`:@@mempool.next-block.min:${Math.floor(s / 60)}:count: min ago`; }
    if (s < 86400) { return $localize`:@@mempool.next-block.h:${Math.floor(s / 3600)}:count: h ago`; }
    return $localize`:@@mempool.next-block.d:${Math.floor(s / 86400)}:count: d ago`;
  }

  clock(value: string | null | undefined): string {
    const at = new Date(String(value || ''));
    return Number.isFinite(at.getTime()) ? at.toISOString().slice(11, 16) + ' UTC' : 'time not reported';
  }

  formatFees(value: unknown): string { return integer(value) ? atomicToDisplay(String(value), 8) + ' BTC' : 'Not reported'; }
  formatWeight(value: unknown, estimate?: unknown, basis?: unknown): string { return templateWeight(value, estimate, basis); }
  ngOnInit(): void {
    let context = this.network;
    this.refresh();
    this.feed?.want(['blocks', 'mempool-blocks']);
    if (this.state?.mempoolBlocks$ && this.state.chainTip$) {
      this.liveRead = combineLatest([this.state.mempoolBlocks$, this.state.chainTip$, this.state.connectionState$]).subscribe(([blocks, tip, connection]) => {
        this.queue = blocks;
        this.live = connection === 2 && blocks !== this.left ? liveNextBlock(blocks, tip) : null; this.cdr.markForCheck();
      });
    }
    this.networkRead = this.state?.networkChanged$.subscribe(() => {
      if (this.network !== context) { context = this.network; this.live = null; this.left = this.queue; this.refresh(); }
    });
  }
  invalidateDiff(): void { this.revision++; this.diffRead?.unsubscribe(); this.activeDiff = null; this.diffMembershipPartial = false; this.loadingDiff = false; this.diffError = null; this.cdr.markForCheck(); }
  refresh(): void {
    if (this.destroyed) { return; }
    this.overviewRead?.unsubscribe(); this.invalidateDiff(); this.overview = null; this.selectedTemplateA = ''; this.selectedTemplateB = ''; this.overviewError = null; this.loadingOverview = true;
    const revision = this.revision, network = this.network;
    // A backend that still sends the transaction lists can take most of a minute, so a shorter limit hides a working page.
    this.overviewRead = this.api.getTemplateOverview$().pipe(timeout(OVERVIEW_WAIT_MS)).subscribe({ next: res => {
      if (this.destroyed || revision !== this.revision || network !== this.network) { return; }
      this.loadingOverview = false;
      if (!validOverview(res, network)) { this.overviewError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); return; }
      this.overview = res; this.selectedTemplateA = res.latest_templates[0]?.template_id ?? ''; this.selectedTemplateB = res.latest_templates[1]?.template_id ?? '';
      const sources = this.chartSources; this.showSource((sources.find((s: any) => s.status === 'active') ?? sources[0])?.source_id ?? '');
    }, error: () => { if (this.destroyed || revision !== this.revision || network !== this.network) { return; } this.loadingOverview = false; this.overviewError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); } });
  }
  compareActiveTemplates(): void {
    if (this.destroyed || this.loadingDiff || !this.overview) { return; }
    this.invalidateDiff(); const revision = this.revision, network = this.network;
    const a = this.overview.latest_templates.find((t: any) => t.template_id === this.selectedTemplateA), b = this.overview.latest_templates.find((t: any) => t.template_id === this.selectedTemplateB);
    if (!a || !b || a.template_id === b.template_id) { this.diffError = $localize`:@@mempool.next-block.pick-two:Pick two different templates.`; return; }
    if (a.height !== b.height || a.prev_block_hash !== b.prev_block_hash) { this.diffError = $localize`:@@mempool.next-block.other-block:These templates build on different blocks.`; return; }
    this.loadingDiff = true;
    this.diffRead = combineLatest([this.whole$(a), this.whole$(b), this.api.diffTemplates$(a.template_id, b.template_id)]).pipe(take(1), timeout(COMPARE_WAIT_MS)).subscribe({ next: ([fullA, fullB, diff]) => {
      if (this.destroyed || revision !== this.revision || network !== this.network || a.template_id !== this.selectedTemplateA || b.template_id !== this.selectedTemplateB) { return; }
      this.loadingDiff = false;
      if (!validDiff(diff, fullA, fullB)) { this.diffError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); return; }
      this.diffMembershipPartial = fullA.tx_count > fullA.txids.length || fullB.tx_count > fullB.txids.length; this.activeDiff = diff; this.cdr.markForCheck();
    }, error: () => { if (this.destroyed || revision !== this.revision || network !== this.network) { return; } this.loadingDiff = false; this.diffError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); } });
  }
  /** The template with its transactions, fetched only when the overview left them out. */
  private whole$(template: any): Observable<any> {
    if (!listLeftOut(template)) { return of(template); }
    return this.api.getTemplate$(template.template_id).pipe(map(full => {
      if (!wholeListOf(full, template)) { throw new Error('This is not the template that was listed.'); }
      return { ...template, txids: full.txids };
    }));
  }
  ngOnDestroy(): void { this.destroyed = true; this.overviewRead?.unsubscribe(); this.networkRead?.unsubscribe(); this.liveRead?.unsubscribe(); this.invalidateDiff(); }
}

function integer(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function text(value: unknown, max = 256): value is string { return typeof value === 'string' && value.length > 0 && value.length <= max; }
function hash(value: unknown): boolean { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }
const utc = observedUtc;
function ids(value: unknown): value is string[] { return Array.isArray(value) && value.length <= 5000 && value.every(hash) && new Set(value).size === value.length; }
/** The overview was asked for counts only, and says it left this list out. */
function listLeftOut(t: any): boolean { return t.tx_count > 0 && t.txids.length === 0 && t.txids_returned_count === 0 && t.txids_truncated === true; }
function wholeListOf(full: any, t: any): boolean {
  return !!full && full.template_id === t.template_id && full.fingerprint_hash === t.fingerprint_hash && full.tx_count === t.tx_count &&
    Array.isArray(full.txids) && full.txids.length === t.tx_count && full.txids.every(hash) && new Set(full.txids).size === full.txids.length;
}
function validOverview(value: any, network: string): boolean {
  if (value?.configured_network !== undefined && value.configured_network !== network || value?.current_observation_context != null && !validTemplateContext(value.current_observation_context,network)) { return false; }
  if (!value || !Array.isArray(value.sources) || value.sources.length > 2 || !integer(value.sources_count) || value.sources_count !== value.sources.length || !integer(value.candidate_templates_count) || value.candidate_templates_count > 200 || !Array.isArray(value.latest_templates) || value.latest_templates.length > 24 || value.latest_templates.length !== Math.min(24,value.candidate_templates_count)) { return false; }
  const sources = new Map<string, any>();
  for (const source of value.sources) {
    if (!source || !text(source.source_id) || sources.has(source.source_id) || !text(source.name) || !['core_gbt','mempool_projection'].includes(source.source_type) || !['active','degraded','offline','not_collected'].includes(source.status) || !(source.software_version === null || text(source.software_version)) || !(source.last_template_at === null || utc(source.last_template_at)) || !(source.last_error === null || text(source.last_error,4096))) { return false; }
    sources.set(source.source_id,source);
  }
  const seen = new Set<string>();
  return value.latest_templates.every((t: any) => {
    const source = sources.get(t?.source_id);
    if (!t || !source || !text(t.template_id,128) || seen.has(t.template_id) || t.source_type !== source.source_type || t.source_name !== source.name || !integer(t.height) || !hash(t.prev_block_hash) || !integer(t.tx_count) || !(t.total_weight === null || integer(t.total_weight)) || !integer(t.total_fees_sats) || !hash(t.fingerprint_hash) || !utc(t.observed_at_utc) || !ids(t.txids) || t.txids.length !== Math.min(5000,t.tx_count) && !listLeftOut(t) || !(t.sigops_count === null || integer(t.sigops_count)) || !(t.coinbase_value_sats === null || integer(t.coinbase_value_sats))) { return false; }
    if (t.configured_network !== undefined && t.configured_network !== network || t.observation_context != null && (!validTemplateContext(t.observation_context,network) || t.observation_context.checkpoint.height + 1 !== t.height || t.observation_context.checkpoint.block_hash !== t.prev_block_hash || t.observation_context.provenance !== (t.source_type === 'core_gbt' ? 'bitcoin-core-gbt' : 'backend-mempool-projection') || Date.parse(t.observation_context.observed_at_utc) > Date.parse(t.observed_at_utc))) { return false; }
    if (t.weight_basis !== undefined && (t.source_type === 'core_gbt' ? t.weight_basis !== 'core-transaction-weights' || !integer(t.total_weight) || t.estimated_weight !== null : t.weight_basis !== 'vsize-derived-estimate' || t.total_weight !== null || !integer(t.estimated_weight))) { return false; }
    if (t.txids_returned_count !== undefined && t.txids_returned_count !== t.txids.length || t.txids_truncated !== undefined && t.txids_truncated !== (t.tx_count > t.txids.length)) { return false; }
    seen.add(t.template_id); return true;
  });
}
function validDiff(value: any, a: any, b: any): boolean {
  const ca = a.observation_context ?? null, cb = b.observation_context ?? null;
  const comparable = sameTemplateContext(ca,cb);
  const expectedContext = !ca || !cb ? 'unavailable' : comparable ? 'same-observed-context' : 'different-observed-context';
  const fullMembership = a.tx_count === a.txids.length && b.tx_count === b.txids.length;
  const setA = new Set<string>(a.txids), setB = new Set<string>(b.txids);
  const expectedAdded = b.txids.filter((id: string) => !setA.has(id)), expectedRemoved = a.txids.filter((id: string) => !setB.has(id));
  const expectedSimilarity = Number((a.txids.filter((id: string) => setB.has(id)).length / Math.max(1,a.txids.length,b.txids.length)).toFixed(4));
  const expectedFee = comparable ? b.total_fees_sats - a.total_fees_sats : null;
  const expectedWeight = comparable && a.total_weight !== null && b.total_weight !== null ? b.total_weight - a.total_weight : null;
  return !!value && value.template_a_id === a.template_id && value.template_b_id === b.template_id && value.height === a.height && typeof value.similarity_score === 'number' && Number.isFinite(value.similarity_score) && value.similarity_score >= 0 && value.similarity_score <= 1 && (!fullMembership || value.similarity_score === expectedSimilarity) && ids(value.added_to_b) && ids(value.removed_from_b) && integer(value.reordered_count) && value.reordered_count <= Math.min(a.tx_count,b.tx_count) &&
    (!fullMembership || JSON.stringify(value.added_to_b) === JSON.stringify(expectedAdded) && JSON.stringify(value.removed_from_b) === JSON.stringify(expectedRemoved)) && value.comparison_context === expectedContext && capturedTemplateContext(value.observation_context_a,ca) && capturedTemplateContext(value.observation_context_b,cb) &&
    value.fee_delta_sats === expectedFee && value.weight_delta === expectedWeight && text(value.explanation,4096);
}
