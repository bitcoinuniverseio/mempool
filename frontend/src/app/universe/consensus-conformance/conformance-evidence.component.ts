import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { Component, Input, OnInit, OnDestroy, Inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { ConsensusConformanceApiService } from './consensus-conformance.service';
@Component({
  selector: 'app-conformance-evidence',
  standalone: true,
  imports: [FactListComponent, PageStateComponent, CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  template: `
    <div class="container-xl py-4">
      <h1>{{ title }}</h1>
      <nav class="nav nav-pills" aria-label="Consensus test pages" i18n-aria-label="@@mempool.agree.consensus-test-pages">
        <a *ngFor="let link of links" class="nav-link" [class.active]="link.modes.includes(mode)" [attr.aria-current]="link.modes[0] === mode ? 'page' : link.modes.includes(mode) ? 'true' : null" [routerLink]="link.path | relativeUrl">{{ link.label }}</a>
      </nav>
      <app-page-state [loading]="loading" [error]="value ? null : error" (retry)="load()"></app-page-state>
      <p class="problem" role="alert" *ngIf="value && error">{{ error }}</p>

      <ng-container *ngIf="value">
        <ng-container *ngIf="results">
          <section class="hero" [class.good]="agree === true" [class.bad]="agree === false">
            <svg viewBox="0 0 300 130" aria-hidden="true">
              <path class="wire" *ngFor="let x of spots" [attr.d]="'M150 34v28H' + x + 'v16'" />
              <rect class="block" x="130" y="4" width="40" height="34" rx="7" /><path class="chain" d="M142 21h16M150 13v16" />
              <g *ngFor="let x of spots; let last = last" [attr.transform]="'translate(' + (x - 28) + ' 78)'"><rect class="node" width="56" height="42" rx="9" /><path class="answer" [class.yes]="agree === true || (agree === false && !last)" [class.no]="agree === false && last" [attr.d]="agree === null ? 'M20 21h16' : agree === false && last ? 'm21 14 14 14M35 14 21 28' : 'm18 21 7 7 14-15'" /></g>
            </svg>
            <h2>{{ agree === null ? say.noResultsYet : agree ? say.theyAllAgree : differ(value.divergences_classified_count) }}</h2>
            <p *ngIf="agree !== null" i18n="@@mempool.agree.n-nodes-gave-their-answer-to-n-tes">{{ value.total_implementations_evaluated | number }} nodes gave their answer to {{ value.total_differential_cases | number }} tests.</p>
            <a class="btn btn-primary" *ngIf="agree === false" [routerLink]="'/labs/consensus/cases' | relativeUrl" i18n="@@mempool.agree.see-the-differences">See the differences</a>
            <a class="btn btn-primary" *ngIf="agree === null" [routerLink]="'/labs/consensus' | relativeUrl" i18n="@@mempool.agree.see-proposed-upgrades">See proposed upgrades</a>
          </section>
          <ng-container *ngIf="value.implementations?.length">
            <h2 i18n="@@mempool.nodes.t-nodes">Nodes</h2>
            <ul class="cards">
              <li *ngFor="let engine of value.implementations"><img *ngIf="isCore(engine)" src="/resources/universe/brands/bitcoin-core.png" alt="" width="44" height="44"><i *ngIf="!isCore(engine)" aria-hidden="true">{{ engine.name.charAt(0) }}</i><span><b>{{ engine.name }}</b>{{ engine.version }}</span></li>
            </ul>
            <details>
              <summary i18n="@@mempool.agree.run-a-test">Run a test</summary>
              <form (ngSubmit)="runCampaign()">
                <label for="conformance-target" i18n="@@mempool.agree.what-to-test">What to test</label>
                <select id="conformance-target" class="form-control" name="target" [(ngModel)]="target" (ngModelChange)="invalidateResult()"><option *ngFor="let t of value.targets" [value]="t.target_id">{{ t.name }}</option></select>
                <label for="conformance-seed" i18n="@@mempool.agree.starting-number">Starting number</label>
                <input id="conformance-seed" class="form-control" type="number" min="0" step="1" name="seed" [(ngModel)]="seed" (ngModelChange)="invalidateResult()">
                <label for="conformance-token" i18n="@@mempool.agree.access-token">Access token</label>
                <input id="conformance-token" class="form-control" type="password" autocomplete="off" name="token" [(ngModel)]="token" (ngModelChange)="invalidateResult()">
                <button id="conformance-run" class="btn btn-primary" [disabled]="busy || !token">{{ busy ? say.running : say.runTest }}</button>
              </form>
            </details>
          </ng-container>
        </ng-container>

        <ng-container *ngIf="mode === 'cases'">
          <section class="hero" *ngIf="!value.cases?.length">
            <svg viewBox="0 0 300 130" aria-hidden="true"><path class="wire" *ngFor="let x of spots" [attr.d]="'M150 34v28H' + x + 'v16'" /><rect class="block" x="130" y="4" width="40" height="34" rx="7" /><path class="chain" d="M142 21h16M150 13v16" /><g *ngFor="let x of spots" [attr.transform]="'translate(' + (x - 28) + ' 78)'"><rect class="node" width="56" height="42" rx="9" /><path class="answer" d="M20 21h16" /></g></svg>
            <h2 i18n="@@mempool.conformance.no-tests">No tests yet</h2>
            <a class="btn btn-primary" [routerLink]="'/labs/consensus/specifications' | relativeUrl" i18n="@@mempool.conformance.rules">Read the rules</a>
          </section>
          <ul class="cards">
            <li *ngFor="let c of value.cases" class="case"><a [routerLink]="['/labs/consensus/case' | relativeUrl, c.case_id]"><svg viewBox="0 0 24 24" aria-hidden="true" [class.bad]="c.has_difference"><circle cx="12" cy="12" r="10" /><path [attr.d]="c.has_difference ? cross : tick" /></svg><span><b>{{ c.title }}</b>{{ c.has_difference ? say.differentAnswers : say.sameAnswer }}</span></a></li>
          </ul>
        </ng-container>

        <ng-container *ngIf="mode === 'case'">
          <h2>{{ value.title }}</h2>
          <ul class="cards">
            <li *ngFor="let o of value.implementation_outcomes"><svg viewBox="0 0 24 24" aria-hidden="true" [class.bad]="o.status !== 'accepted'"><circle cx="12" cy="12" r="10" /><path [attr.d]="o.status === 'accepted' ? tick : cross" /></svg><span><b>{{ o.implementation_id }}</b>{{ answers[o.status] ?? o.status }}</span></li>
          </ul>
          <p class="problem" *ngFor="let e of missed" i18n="@@mempool.agree.n-gave-the-wrong-answer">{{ e.implementation_id }} gave the wrong answer.</p>
          <details *ngIf="value.input_hex_sample"><summary i18n="@@mempool.agree.what-was-tested">What was tested</summary><code>{{ value.input_hex_sample }}</code></details>
          <details>
            <summary i18n="@@mempool.agree.test-again">Test again</summary>
            <form (ngSubmit)="replay()">
              <label for="conformance-token" i18n="@@mempool.agree.access-token">Access token</label>
              <input id="conformance-token" class="form-control" type="password" autocomplete="off" name="token" [(ngModel)]="token" (ngModelChange)="invalidateResult()">
              <button id="conformance-replay" class="btn btn-primary" [disabled]="busy || !token">{{ busy ? say.running : say.testAgain }}</button>
            </form>
          </details>
        </ng-container>

        <ng-container *ngIf="mode === 'formal'">
          <section class="hero" *ngIf="!value.formal_artifacts?.length">
            <svg viewBox="0 0 300 130" aria-hidden="true"><path class="wire" *ngFor="let x of spots" [attr.d]="'M150 34v28H' + x + 'v16'" /><rect class="block" x="130" y="4" width="40" height="34" rx="7" /><path class="chain" d="M142 21h16M150 13v16" /><g *ngFor="let x of spots" [attr.transform]="'translate(' + (x - 28) + ' 78)'"><rect class="node" width="56" height="42" rx="9" /><path class="answer" d="M20 21h16" /></g></svg>
            <h2 i18n="@@mempool.conformance.no-proofs">No proofs yet</h2>
            <a class="btn btn-primary" [routerLink]="'/labs/consensus/specifications' | relativeUrl" i18n="@@mempool.conformance.rules">Read the rules</a>
          </section>
          <article *ngFor="let artifact of value.formal_artifacts"><h2>{{ artifact.title }}</h2><app-fact-list [record]="artifact"></app-fact-list></article>
        </ng-container>

        <ul class="cards" *ngIf="mode === 'specifications'">
          <li *ngFor="let rule of rules" class="case"><a [href]="'https://github.com/bitcoin/bips/blob/master/bip-' + rule.file + '.mediawiki'" target="_blank" rel="noopener noreferrer"><i aria-hidden="true">{{ rule.bip }}</i><span><b>{{ rule.name }}</b>BIP {{ rule.bip }}</span></a></li>
        </ul>
      </ng-container>

      <section class="hero" id="conformance-result" aria-live="polite" *ngIf="result" [class.good]="mode === 'case' ? result.reproduced : result.divergences_found === 0" [class.bad]="mode === 'case' ? !result.reproduced : result.divergences_found > 0">
        <h2>{{ mode === 'case' ? (result.reproduced ? say.sameResultAgain : say.aDifferentResultThisTime) : (result.divergences_found > 0 ? say.differentAnswers : say.theyAllAgree) }}</h2>
        <p *ngIf="mode !== 'case'" i18n="@@mempool.agree.n-tested-n-different">{{ result.total_inputs_evaluated | number }} tested, {{ result.divergences_found | number }} different.</p>
        <a class="btn btn-primary" *ngIf="mode !== 'case'" [routerLink]="'/labs/consensus/cases' | relativeUrl" i18n="@@mempool.agree.see-the-tests">See the tests</a>
      </section>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 24px 0 12px; }
    nav { gap: 4px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; }
    .hero { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; flex-direction: column; gap: 12px; margin-top: 16px; padding: 32px 16px; text-align: center; }
    .hero h2 { font-size: 1.6rem; margin: 0; }
    .hero p { font-size: 1.1rem; margin: 0; text-wrap: balance; }
    .hero > svg { max-width: clamp(420px, 40vw, 588px); width: 100%; }
    .wire { fill: none; stroke: var(--u-border-strong); stroke-width: 3; }
    .block { fill: var(--u-brand); }
    .chain { stroke: var(--u-brand-contrast); stroke-linecap: round; stroke-width: 3; }
    .node { fill: var(--u-surface-inset); stroke: var(--u-text-muted); stroke-width: 2; }
    .answer { fill: none; stroke: var(--u-text-muted); stroke-linecap: round; stroke-linejoin: round; stroke-width: 4.5; }
    .good { border-color: var(--u-state-proven); }
    .answer.yes { stroke: var(--u-state-proven); }
    .answer.no { stroke: var(--u-state-unavailable); }
    .bad { border-color: var(--u-state-unavailable); }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; }
    .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); list-style: none; margin: 0 0 16px; padding: 0; }
    .cards li:not(.case), .cards a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 14px; height: 100%; min-height: 76px; padding: 14px 16px; text-decoration: none; }
    .cards a:hover { border-color: var(--u-brand); }
    .cards span { min-width: 0; overflow-wrap: anywhere; }
    .cards b { display: block; }
    .cards img { background: #fff; border-radius: 50%; padding: 2px; }
    .cards i { align-items: center; background: var(--u-brand-subtle); border-radius: 10px; color: var(--u-brand); display: flex; flex: none; font-style: normal; font-weight: 800; height: 44px; justify-content: center; min-width: 44px; padding: 0 6px; }
    .cards svg { fill: none; flex: none; height: 40px; stroke: var(--u-state-proven); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 40px; }
    .cards svg.bad { stroke: var(--u-state-unavailable); }
    .problem { border-left: 4px solid var(--u-state-unavailable); padding: 8px 14px; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; list-style: none; min-height: 48px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); width: 10px; }
    details[open] summary::after { transform: translateY(2px) rotate(-135deg); }
    form { display: flex; flex-direction: column; gap: 8px; max-width: 480px; }
    label { font-weight: 600; margin: 8px 0 0; }
    .form-control { min-height: 44px; }
    code { display: block; overflow-wrap: anywhere; }
  `],
})
export class ConformanceEvidenceComponent implements OnInit, OnDestroy {
  differ(count: number): string { return count === 1 ? $localize`:@@mempool.agree-say.one:1 different answer` : $localize`:@@mempool.agree-say.many:${count.toLocaleString('en-US')}:n: different answers`; }
  /** Words the page switches between. */
  readonly say = {
    noResultsYet: $localize`:@@mempool.agree-say.no-results-yet:No results yet`,
    theyAllAgree: $localize`:@@mempool.agree-say.they-all-agree:They all agree`,
    running: $localize`:@@mempool.agree-say.running:Running…`,
    runTest: $localize`:@@mempool.agree-say.run-test:Run test`,
    differentAnswers: $localize`:@@mempool.agree-say.different-answers:Different answers`,
    sameAnswer: $localize`:@@mempool.agree-say.same-answer:Same answer`,
    testAgain: $localize`:@@mempool.agree.test-again:Test again`,
    sameResultAgain: $localize`:@@mempool.agree-say.same-result-again:Same result again`,
    aDifferentResultThisTime: $localize`:@@mempool.agree-say.a-different-result-this-time:A different result this time`,
  };
  @Input() mode = 'overview';
  value: any = null;
  result: any = null;
  loading = false;
  error: string | null = null;
  busy = false;
  token = '';
  target = 'transaction_parse';
  seed = 42;
  private request?: Subscription;
  private read?: Subscription;
  private generation = 0;
  /** The three result pages show the same thing, so they share one tab. */
  readonly links = [
    { label: $localize`:@@80ed5b776a26a78099e230e0e89d96c33ba44e24:Results`, path: '/labs/consensus/conformance', modes: ['overview', 'differential', 'corpora'] },
    { label: $localize`:@@mempool.agree-say.tests:Tests`, path: '/labs/consensus/cases', modes: ['cases', 'case'] },
    { label: $localize`:@@mempool.liquid.rules:Rules`, path: '/labs/consensus/specifications', modes: ['specifications', 'formal'] },
  ];
  readonly rules = [
    { bip: 141, file: '0141', name: 'SegWit' }, { bip: 340, file: '0340', name: $localize`:@@mempool.agree-say.schnorr-signatures:Schnorr signatures` },
    { bip: 341, file: '0341', name: 'Taproot' }, { bip: 342, file: '0342', name: $localize`:@@mempool.agree-say.taproot-scripts:Taproot scripts` },
  ];
  readonly answers: Record<string, string> = { accepted: $localize`:@@mempool.agree-say.said-yes:Said yes`, rejected: $localize`:@@mempool.agree-say.said-no:Said no`, crash: $localize`:@@mempool.agree-say.crashed:Crashed`, timeout: $localize`:@@mempool.agree-say.took-too-long:Took too long`, unsupported: $localize`:@@mempool.agree-say.cannot-test-this:Cannot test this` };
  readonly tick = 'm7.500 12.500 3 3 6-7';
  readonly cross = 'm8.500 8.500 7 7M15.500 8.500l-7 7';
  get results(): boolean { return this.links[0].modes.includes(this.mode); }
  /** Whether the nodes agree. Null until something was really tested. */
  get agree(): boolean | null {
    const tested = this.value?.total_differential_cases, different = this.value?.divergences_classified_count;
    return tested > 0 && typeof different === 'number' ? different === 0 : null;
  }
  /** One node in the picture for each node that was tested. */
  get spots(): number[] { return this.value?.total_implementations_evaluated === 2 ? [90, 210] : [50, 150, 250]; }
  get missed(): any[] { return (this.value?.expectations ?? []).filter((e: any) => !e.passed); }
  isCore(engine: any): boolean { return /bitcoin core/i.test(engine.name); }
  get title(): string {
    return { cases: $localize`:@@mempool.agree-say.node-tests:Node tests`, case: $localize`:@@mempool.agree-say.node-test:Node test`, formal: $localize`:@@mempool.agree-say.proofs:Proofs`, specifications: $localize`:@@mempool.agree-say.the-written-rules:The written rules` }[this.mode] ?? $localize`:@@mempool.agree-say.do-bitcoin-nodes-agree:Do Bitcoin nodes agree?`;
  }
  constructor(
    @Inject(ActivatedRoute) private route: ActivatedRoute,
    @Inject(ConsensusConformanceApiService) private api: ConsensusConformanceApiService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef
  ) {}
  ngOnInit() { this.load(); }
  load() {
    this.read?.unsubscribe();
    this.read = this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.reset();
          const id = params.get('caseId');
          if (this.mode === 'case' && !id)
            return of({ loading: false, value: null, error: $localize`:@@mempool.agree-say.case-not-found:Case not found.` });
          return this.api.watch$(
            this.mode === 'case'
              ? '/cases/' + encodeURIComponent(id ?? '')
              : this.mode === 'cases'
                ? '/cases'
                : this.mode === 'formal'
                  ? '/formal-artifacts'
                  : '/overview'
          );
        })
      )
      .subscribe((state) => {
        if (state.loading) this.reset();
        this.loading = state.loading;
        this.value = state.value;
        this.error = state.error;
        this.cdr.markForCheck();
      });
  }
  invalidateResult() {
    this.generation++;
    this.request?.unsubscribe();
    this.result = null;
    this.busy = false;
    this.error = null;
  }
  private reset() {
    this.invalidateResult();
    this.value = null;
    this.token = '';
  }
  runCampaign() {
    if (!Number.isSafeInteger(this.seed) || this.seed < 0) {
      this.error = $localize`:@@mempool.agree-say.enter-a-whole-number-of-0-or-more:Enter a whole number of 0 or more.`;
      return;
    }
    if (!this.token || this.busy) return;
    this.execute(this.api.startCampaign$(this.target, this.seed, this.token));
  }
  replay() {
    if (!this.value?.case_id || !this.token || this.busy) return;
    this.execute(this.api.replayCase$(this.value.case_id, this.token));
  }
  private execute(call: any) {
    this.invalidateResult();
    const generation = this.generation;
    this.busy = true;
    this.request = call.subscribe({
      next: (result: any) => {
        if (generation !== this.generation) return;
        this.result = result;
        this.busy = false;
        this.cdr.markForCheck();
      },
      error: (e: any) => {
        if (generation !== this.generation) return;
        this.result = null;
        this.busy = false;
        this.error =
          e?.status === 403
            ? $localize`:@@mempool.agree-say.access-token-rejected:Access token rejected.`
            : $localize`:@@mempool.agree-say.could-not-run-this-check:Could not run this check.`;
        this.cdr.markForCheck();
      },
    });
  }
  ngOnDestroy() {
    this.reset();
    this.read?.unsubscribe();
  }
}
