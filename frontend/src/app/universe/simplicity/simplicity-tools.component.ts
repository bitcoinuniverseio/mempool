import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SimplicityCompilerService, SimplicityCompiledOutput } from './simplicity-compiler.service';
import { LockKind, SimplicityHeadComponent, SimplicityPictureComponent, SIMPLICITY_STYLES } from './simplicity-look';

/** Three rules the bundled compiler accepts. The key is the public generator point, so no one can mistake it for a wallet. */
const EXAMPLES: { kind: LockKind; name: string; says: string; source: string; witness: string }[] = [
  { kind: 'time', name: $localize`:@@mempool.vault-plan.wait:Wait`, says: $localize`:@@mempool.sc-build.opens-at-block-1-000-000:Opens at block 1,000,000`, witness: '{}',
    source: 'fn main() {\n    let height: Height = 1000000;\n    jet::check_lock_height(height);\n}' },
  { kind: 'number', name: $localize`:@@mempool.sc-build.secret-number:Secret number`, says: $localize`:@@mempool.sc-build.opens-with-the-right-number:Opens with the right number`, witness: '{"VALUE":{"value":"42","type":"u32"}}',
    source: 'fn main() {\n    let value: u32 = witness::VALUE;\n    assert!(jet::eq_32(value, 42));\n}' },
  { kind: 'key', name: $localize`:@@mempool.sc-build.one-owner:One owner`, says: $localize`:@@mempool.sc-build.opens-with-one-key:Opens with one key`, witness: `{"SIGNATURE":{"value":"0x${'00'.repeat(64)}","type":"Signature"}}`,
    source: 'fn main() {\n    let owner: Pubkey = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798;\n    let message: u256 = jet::sig_all_hash();\n    jet::bip_0340_verify((owner, message), witness::SIGNATURE);\n}' },
];

@Component({
  selector: 'app-simplicity-tools',
  standalone: true,
  imports: [CommonModule, FormsModule, SimplicityHeadComponent, SimplicityPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head heading="Lock coins with a rule" i18n-heading="@@mempool.sc-build.lock-coins-with-a-rule"></app-simplicity-head>

      <div class="choices" role="group" aria-label="Examples" i18n-aria-label="@@mempool.sc-build.examples">
        <button type="button" *ngFor="let e of examples" class="btn" [class.btn-primary]="kind === e.kind" [class.btn-outline-secondary]="kind !== e.kind" [attr.aria-pressed]="kind === e.kind" (click)="pickExample(e.kind)">{{ e.name }}</button>
      </div>

      <section class="panel">
        <ng-container *ngIf="shown as e">
          <app-simplicity-picture [kind]="e.kind"></app-simplicity-picture>
          <h2>{{ e.says }}</h2>
          <span class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        </ng-container>
        <h2 *ngIf="!shown" i18n="@@mempool.sc-build.your-own-rule">Your own rule</h2>
        <label class="visually-hidden" for="simplicity-tools-source" i18n="@@mempool.sc-build.program">Program</label>
        <textarea id="simplicity-tools-source" class="code" rows="6" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="sourceCode" (ngModelChange)="edited()"></textarea>
        <button type="button" class="btn btn-primary" (click)="compile()" [disabled]="compiling">{{ compiling ? say.building : say.buildIt }}</button>
        <details>
          <summary i18n="@@mempool.sc-build.values">Values</summary>
          <label for="simplicity-witness" i18n="@@mempool.sc-build.to-open-it-stays-on-this-device">To open it (stays on this device)</label>
          <textarea id="simplicity-witness" class="code" [(ngModel)]="witnessJson" (ngModelChange)="edited()" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
          <label for="simplicity-arguments" i18n="@@mempool.sc-build.settings">Settings</label>
          <textarea id="simplicity-arguments" class="code" [(ngModel)]="argumentsJson" (ngModelChange)="edited()" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
        </details>
      </section>

      <section class="panel" *ngIf="error" role="alert">
        <div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div>
        <h2 i18n="@@mempool.sc-build.it-does-not-build-yet">It does not build yet</h2>
        <p class="why">{{ reason }}</p>
        <details *ngIf="reason !== error"><summary i18n="@@mempool.common.details">Details</summary><pre class="code" tabindex="0">{{ error }}</pre></details>
      </section>

      <section class="panel" *ngIf="compiledOutput as out" role="status">
        <div class="verdict good"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg></div>
        <h2 i18n="@@mempool.sc-build.it-builds">It builds</h2>
        <ul class="facts"><li><strong i18n="@@mempool.sc-build.n-bytes">{{ size | number }} bytes</strong><span i18n="@@mempool.sc-build.size">Size</span></li></ul>
        <p i18n="@@mempool.sc-build.not-tested-with-real-coins">Not tested with real coins.</p>
        <button type="button" class="btn btn-outline-primary" (click)="copy()">{{ copied ? say.copied : say.copyTheProgram }}</button>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.sc-build.fingerprint-cmr">Fingerprint (CMR)</dt><dd>{{ out.cmr }}</dd>
            <dt i18n="@@mempool.sc-build.program-base64">Program (base64)</dt><dd>{{ out.program_base64 }}</dd>
            <dt i18n="@@mempool.sc-build.values-to-open-it-base64">Values to open it (base64)</dt><dd>{{ out.witness_base64 || say.none }}</dd>
            <dt i18n="@@mempool.sc-build.cost">Cost</dt><dd>{{ out.static_cost | number }} milliweight units</dd>
            <dt i18n="@@mempool.sc-build.memory">Memory</dt><dd>{{ out.memory_bound | number }} bits, {{ out.extra_frames }} extra frames</dd>
            <dt i18n="@@mempool.sc-one.type">Type</dt><dd>{{ out.program_type }}</dd>
            <dt i18n="@@mempool.sc-build.built-with">Built with</dt><dd>{{ out.version }}</dd>
          </dl>
        </details>
      </section>
    </div>
  `,
  styles: [SIMPLICITY_STYLES, `
    .choices { display: grid; gap: 8px; grid-template-columns: repeat(3, 1fr); margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); }
    .choices .btn { padding-inline: 8px; white-space: normal; }
    .why { max-width: 100%; overflow-wrap: anywhere; }
    pre { margin: 0; overflow-x: auto; }
  `],
})
export class SimplicityToolsComponent implements OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    building: $localize`:@@mempool.sc-build.building:Building…`,
    buildIt: $localize`:@@mempool.sc-build.build-it:Build it`,
    copied: $localize`:@@mempool.ms-lock.copied:Copied`,
    copyTheProgram: $localize`:@@mempool.sc-build.copy-the-program:Copy the program`,
    none: $localize`:@@mempool.sc-one.none:None`,
  };
  readonly examples = EXAMPLES;
  sourceCode = EXAMPLES[0].source;
  copied = false;
  argumentsJson = '{}';
  witnessJson = '{}';
  compiling = false;
  compiledOutput: SimplicityCompiledOutput | null = null;
  error: string | null = null;
  private generation = 0;
  private cancel: (() => void) | null = null;
  constructor(private cdr: ChangeDetectorRef, private compiler: SimplicityCompilerService) {}
  /** The example still in the editor, unchanged. */
  get shown() { return EXAMPLES.find(e => e.source === this.sourceCode); }
  get kind(): LockKind | null { return this.shown?.kind ?? null; }
  /** The compiler points at the code with carets; the reason follows them. */
  get reason(): string {
    const line = /^\s*(\d+) \|/m.exec(this.error ?? '')?.[1], why = /\^+ *([^\n]+)/.exec(this.error ?? '')?.[1];
    return why ? (line ? 'Line ' + line + ': ' : '') + why.replace(/`/g, '') : this.error ?? '';
  }
  get size(): number { return this.compiledOutput ? atob(this.compiledOutput.program_base64).length : 0; }
  edited(): void {
    this.generation++; this.cancel?.(); this.cancel = null;
    this.compiling = false; this.compiledOutput = null; this.error = null; this.copied = false;
  }
  loadSample(kind: LockKind = 'number'): void {
    const example = EXAMPLES.find(e => e.kind === kind)!;
    this.edited();
    this.sourceCode = example.source;
    this.argumentsJson = '{}';
    this.witnessJson = example.witness;
    this.cdr.markForCheck();
  }
  /** Picking an example builds it: one tap to a result. */
  pickExample(kind: LockKind): void { this.loadSample(kind); void this.compile(); }
  async copy(): Promise<void> {
    const text = this.compiledOutput?.program_base64;
    try { if (text) { await navigator.clipboard.writeText(text); this.copied = this.compiledOutput?.program_base64 === text; } } catch { this.copied = false; }
    this.cdr.markForCheck();
  }
  async compile(): Promise<void> {
    this.edited(); const generation = this.generation; this.compiling = true;
    const task = this.compiler.compile(this.sourceCode, this.argumentsJson, this.witnessJson); this.cancel = task.cancel;
    try { const result = await task.promise; if (generation === this.generation) this.compiledOutput = result; }
    catch (error) { if (generation === this.generation) this.error = error instanceof Error ? error.message : 'Compilation failed.'; }
    finally { if (generation === this.generation) { this.compiling = false; this.cancel = null; this.cdr.markForCheck(); } }
  }
  ngOnDestroy(): void { this.edited(); this.witnessJson = '{}'; }
}
