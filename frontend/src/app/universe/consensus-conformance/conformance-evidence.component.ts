import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { Component, Input, OnInit, OnDestroy, Inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ConsensusConformanceApiService } from './consensus-conformance.service';
@Component({
  selector: 'app-conformance-evidence',
  standalone: true,
  imports: [FactListComponent, CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  template: ` <section class="container-xl py-4">
    <h1>{{ title }}</h1>
    <nav class="nav nav-pills gap-2 mb-4" aria-label="Consensus test pages">
      <a *ngFor="let link of links" class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="link.path | relativeUrl">{{ link.label }}</a>
    </nav>
    <p role="status" *ngIf="loading">Loading…</p>
    <p class="text-muted" role="status" *ngIf="error">{{ error }}</p>
    <ng-container *ngIf="value">
      <ng-container *ngIf="mode === 'overview' || mode === 'differential' || mode === 'corpora'">
        <p *ngIf="!configured" class="text-muted" role="status">Not available right now.</p>
        <ng-container *ngIf="configured">
          <dl class="facts">
            <div><dt>Inputs tested</dt><dd>{{ value.total_differential_cases | number }}</dd></div>
            <div><dt>Nodes tested</dt><dd>{{ value.total_implementations_evaluated | number }}</dd></div>
            <div><dt>Differences found</dt><dd>{{ value.divergences_classified_count | number }}</dd></div>
            <div><dt>Proofs</dt><dd>{{ value.machine_proved_formal_theorems_count | number }}</dd></div>
          </dl>
          <h2 class="h4">Nodes</h2>
          <ul>
            <li *ngFor="let engine of value.implementations">
              {{ engine.name }} {{ engine.version }}<span *ngIf="engine.health_status">: {{ engine.health_status }}</span>
              <small class="d-block text-break" *ngIf="engine.build_hash">Build: {{ engine.build_hash }}</small>
            </li>
          </ul>
        </ng-container>
        <details class="operators">
        <summary>For operators</summary>
        <p>
          Status: <strong>{{ value.availability }}</strong>
        </p>
        <h2 class="h4">What gets tested</h2>
        <ul>
          <li *ngFor="let t of value.targets">
            <strong>{{ t.name }}</strong
            >: {{ t.description }}
          </li>
        </ul>
        <form class="card card-body mb-4" (ngSubmit)="runCampaign()">
          <h2 class="h4">Run a test</h2>
          <label for="conformance-target">What to test</label
          ><select
            id="conformance-target"
            class="form-control mb-2"
            name="target"
            [(ngModel)]="target"
            (ngModelChange)="invalidateResult()"
          >
            <option *ngFor="let t of value.targets" [value]="t.target_id">{{ t.name }}</option></select
          ><label for="conformance-seed">Seed (whole number)</label
          ><input
            id="conformance-seed"
            class="form-control mb-2"
            type="number"
            min="0"
            step="1"
            name="seed"
            [(ngModel)]="seed"
            (ngModelChange)="invalidateResult()"
          /><label for="conformance-token">Access token</label
          ><input
            id="conformance-token"
            class="form-control mb-2"
            type="password"
            autocomplete="off"
            name="token"
            [(ngModel)]="token"
            (ngModelChange)="invalidateResult()"
          />
          <p class="small">The token is never saved.</p>
          <button id="conformance-run" class="btn btn-primary" [disabled]="busy || !token">
            {{ busy ? 'Running…' : 'Run test' }}
          </button>
        </form>
        <h2 class="h4">Still to do</h2>
        <ul>
          <li *ngFor="let item of value.unsupported_acceptance">{{ item }}</li>
        </ul>
        </details>
      </ng-container>
      <ng-container *ngIf="mode === 'cases'"
        ><p *ngIf="!value.cases?.length">No cases yet.</p>
        <ul>
          <li *ngFor="let c of value.cases">
            <a [routerLink]="['/labs/consensus/case' | relativeUrl, c.case_id]">{{ c.title }}</a>:
            {{ c.has_difference ? 'Difference found' : 'No difference' }}; {{ c.target }}
          </li>
        </ul></ng-container
      >
      <ng-container *ngIf="mode === 'case'"
        ><h2 class="h4">{{ value.title }}</h2>
        <p class="text-break text-muted">{{ value.case_id }}</p>
        <p *ngIf="value.severity">Severity: {{ value.severity }}</p>
        <label for="conformance-case-hex">Input (hex)</label
        ><textarea
          id="conformance-case-hex"
          class="form-control font-monospace"
          rows="4"
          readonly
          [value]="value.input_hex_sample ?? ''"
        ></textarea>
        <h3 class="h5 mt-3">Results by node</h3>
        <div *ngFor="let o of value.implementation_outcomes" class="card card-body mb-2">
          <app-fact-list [record]="o"></app-fact-list>
        </div>
        <h3 class="h5">Expected results</h3>
        <p *ngFor="let e of value.expectations">
          {{ e.implementation_id }} expected {{ e.expected }}, observed {{ e.actual }}:
          {{ e.passed ? 'matched' : 'FAILED' }}
        </p>
        <label for="conformance-token">Access token</label
        ><input
          id="conformance-token"
          class="form-control mb-2"
          type="password"
          autocomplete="off"
          [(ngModel)]="token"
          (ngModelChange)="invalidateResult()"
        /><button id="conformance-replay" class="btn btn-primary" (click)="replay()" [disabled]="busy || !token">
          {{ busy ? 'Replaying…' : 'Replay case' }}
        </button></ng-container
      >
      <ng-container *ngIf="mode === 'formal'"
        ><p>{{ value.availability }}</p>
        <p *ngIf="!value.formal_artifacts?.length">
          No proofs yet.
        </p>
        <article *ngFor="let artifact of value.formal_artifacts">
          <h2 class="h4">{{ artifact.title }}</h2>
          <p>{{ artifact.scope }}</p>
          <app-fact-list [record]="artifact"></app-fact-list>
        </article></ng-container
      >
      <ng-container *ngIf="mode === 'specifications'"
        ><p>Links to the written rules.</p>
        <ul class="spec-links">
          <li *ngFor="let bip of [141, 340, 341, 342]">
            <a [href]="'https://github.com/bitcoin/bips/blob/master/bip-' + bip + '.mediawiki'">BIP {{ bip }}</a>
          </li>
        </ul></ng-container
      >
    </ng-container>
    <article class="alert alert-info mt-4" id="conformance-result" *ngIf="result">
      <h2 class="h4">
        {{
          mode === 'case'
            ? result.reproduced
              ? 'Same result'
              : 'Different result'
            : 'Test ' + result.status
        }}
      </h2>
      <p>{{ result.scope }}</p>
      <p *ngIf="mode !== 'case'">
        {{ result.total_inputs_evaluated }} inputs, {{ result.divergences_found }} differences,
        {{ result.expectation_failures }} failures.
      </p>
      <a *ngIf="mode !== 'case'" [routerLink]="'/labs/consensus/cases' | relativeUrl"
        >View cases</a
      >
      <app-fact-list [record]="result"></app-fact-list>
    </article>
  </section>`,
  styles: [`
    /* Stacked list links sit close together; keep a full touch target each. */
    .facts { display: grid; gap: var(--u-space-3); grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
    .facts div { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: var(--u-space-4); }
    .facts dt { color: var(--u-text-muted); font-size: 0.8rem; font-weight: 400; }
    .facts dd { font-size: 1.4rem; font-weight: 700; margin: 0; }
    .operators summary { align-items: center; cursor: pointer; display: inline-flex; min-height: var(--u-touch-target); }
    .spec-links a { align-items: center; display: inline-flex; min-height: var(--u-touch-target); }
  `],
})
export class ConformanceEvidenceComponent implements OnInit, OnDestroy {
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
  links = [
    { label: 'Overview', path: '/labs/consensus/conformance' },
    { label: 'Node diffs', path: '/labs/consensus/differential' },
    { label: 'Cases', path: '/labs/consensus/cases' },
    { label: 'Proofs', path: '/labs/consensus/formal' },
    { label: 'Specs', path: '/labs/consensus/specifications' },
    { label: 'Inputs', path: '/labs/consensus/corpora' },
  ];
  /** Nothing to count until a node is set up. */
  get configured(): boolean {
    return (this.value?.implementations?.length ?? 0) > 0;
  }
  get title() {
    return (
      {
        overview: 'Consensus tests',
        differential: 'Node differences',
        corpora: 'Test inputs',
        cases: 'Test cases',
        case: 'Test case',
        formal: 'Proofs',
        specifications: 'Specifications',
      } as any
    )[this.mode];
  }
  constructor(
    @Inject(ActivatedRoute) private route: ActivatedRoute,
    @Inject(ConsensusConformanceApiService) private api: ConsensusConformanceApiService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef
  ) {}
  ngOnInit() {
    this.read = this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.reset();
          const id = params.get('caseId');
          if (this.mode === 'case' && !id)
            return of({ loading: false, value: null, error: 'Case not found.' });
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
      this.error = 'Enter a whole number of 0 or more.';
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
            ? 'Access token rejected.'
            : 'Could not run this check.';
        this.cdr.markForCheck();
      },
    });
  }
  ngOnDestroy() {
    this.reset();
    this.read?.unsubscribe();
  }
}
