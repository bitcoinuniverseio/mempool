import { Component, Inject, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { Observable, Subscription } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { IntelligenceApiService } from './intelligence-api.service';

const SAMPLE_SCRIPT = '0014751e76e8199196d454941c45d1b3a323f1433bd6';
const SAMPLE_DESCRIPTOR = 'wpkh(0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798)';
const SAMPLE_PSBT = 'cHNidP8BAD0CAAAAAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAD/////AQAAAAAAAAAAAWoAAAAAAAAA';
const SAMPLE_TRANSACTION = '0100000001c997a5e56e104102fa209c6a852dd90660a20b2d9c352423edce25857fcd3704000000004847304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901ffffffff0200ca9a3b00000000434104ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84cac00286bee0000000043410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac00000000';
const SAMPLE_SIM_SCRIPT = '935587';
const SAMPLE_WITNESS = '02\n03';
const SAMPLE_MINISCRIPT = 'or(pk(0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798),and(pk(02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5),older(144)))';
const SAMPLE_TAPROOT = 'tr(0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798,{pk(02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5),and_v(v:pk(02f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9),older(144))})';

@Component({
  selector: 'app-script-workbench',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header">
        <div class="title-row">
          <h1>Script tools</h1>
        </div>
      </header>

      <!-- Tab Navigation -->
      <ul class="nav nav-tabs workbench-tabs mb-4" role="tablist" data-scroll-region>
        <li class="nav-item" role="presentation">
          <button class="nav-link" [class.active]="activeTab === 'script'" (click)="selectTab('script')" role="tab" [attr.aria-selected]="activeTab === 'script'">Script</button>
        </li>
        <li class="nav-item" role="presentation">
          <button class="nav-link" [class.active]="activeTab === 'descriptor'" (click)="selectTab('descriptor')" role="tab" [attr.aria-selected]="activeTab === 'descriptor'">Descriptor</button>
        </li>
        <li class="nav-item" role="presentation">
          <button class="nav-link" [class.active]="activeTab === 'psbt'" (click)="selectTab('psbt')" role="tab" [attr.aria-selected]="activeTab === 'psbt'">PSBT</button>
        </li>
        <li class="nav-item" role="presentation" *ngFor="let tab of extraTabs">
          <button class="nav-link" [class.active]="activeTab === tab.id" (click)="selectTab(tab.id)" role="tab" [attr.aria-selected]="activeTab === tab.id">{{ tab.label }}</button>
        </li>
      </ul>

      <!-- Loading State -->
      <div *ngIf="loading" class="card p-4 text-center mb-4" role="status">
        <div class="spinner-border text-primary mx-auto" role="status"></div>
        <p class="mt-2 text-muted mb-0">{{ loadingLabel }}</p>
      </div>

      <div *ngIf="loadError" id="workbench-load-error" class="alert alert-danger mb-4" role="alert">
        {{ loadError }}
      </div>

      <!-- Script Analyzer Tab -->
      <div *ngIf="activeTab === 'script'">
        <section class="card mb-4">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap" style="gap: 0.5rem;">
            <h2 class="h5 mb-0">Script hex <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
            <div class="d-flex" style="gap: 0.5rem;">
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleScript()">Try sample</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!scriptInput && !scriptResult && !loadError" (click)="clearCurrentTab()">Clear</button>
            </div>
          </div>
          <div class="card-body">
            <div class="mb-3">
              <label for="script-hex-input" class="visually-hidden">Script hex</label>
              <input
                id="script-hex-input"
                type="text"
                class="form-control font-monospace"
                [attr.aria-describedby]="loadError ? 'workbench-load-error' : null"
                [(ngModel)]="scriptInput" (ngModelChange)="invalidateResults()"
                placeholder="0014751e76e8199196d454941c45d1b3a323f1433bd6"
              />
            </div>
            <button class="btn btn-primary" [disabled]="loading || !scriptInput.trim()" (click)="analyzeScript()">Analyze script</button>
          </div>
        </section>

        <!-- Initial Empty State -->
        <div *ngIf="!scriptResult && !loading" class="card p-4 text-center text-muted mb-4">
          Paste a script or try the sample.
        </div>

        <section *ngIf="scriptResult && !loading" class="card mb-4">
          <div class="card-header">
            <h4 class="h5 mb-0">Result <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h4>
          </div>
          <div class="card-body">
            <div class="row g-3 mb-3">
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Relay</div>
                <span class="badge" [ngClass]="scriptResult.is_standard ? 'badge-success' : 'badge-warning'">
                  {{ scriptResult.is_standard === null ? 'Not evaluated' : scriptResult.is_standard ? 'Standard' : 'Non-standard' }}
                </span>
              </div>
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Type</div>
                <div class="fw-bold">{{ scriptResult.script_type }}</div>
              </div>
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Opcodes</div>
                <div class="fw-bold">{{ scriptResult.op_count }}</div>
              </div>
            </div>

            <div class="mb-3">
              <div class="text-muted small mb-1">Readable script</div>
              <pre class="p-3 bg-dark-subtle rounded font-monospace small overflow-auto text-break">{{ scriptResult.asm }}</pre>
            </div>

            <p>{{ scriptResult.analysis_scope }}</p>
            <ul><li *ngFor="let warning of scriptResult.malleability_warnings">{{ warning }}</li></ul>
          </div>
        </section>
      </div>

      <!-- Descriptor Engine Tab -->
      <div *ngIf="activeTab === 'descriptor'">
        <section class="card mb-4">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap" style="gap: 0.5rem;">
            <h2 class="h5 mb-0">Output descriptor <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
            <div class="d-flex" style="gap: 0.5rem;">
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleDescriptor()">Try sample</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!descriptorInput && !descriptorResult && !loadError" (click)="clearCurrentTab()">Clear</button>
            </div>
          </div>
          <div class="card-body">
            <div class="mb-3">
              <label for="descriptor-input" class="form-label small text-muted">Descriptor</label>
              <input
                id="descriptor-input"
                type="text"
                class="form-control font-monospace"
                [attr.aria-describedby]="loadError ? 'workbench-load-error' : null"
                [(ngModel)]="descriptorInput" (ngModelChange)="invalidateResults()"
                placeholder="wpkh([d34db33f/84h/0h/0h]xpub.../0/*)#checksum"
              />
            </div>
            <button class="btn btn-primary" [disabled]="loading || !descriptorInput.trim()" (click)="parseDescriptor()">Parse descriptor</button>
          </div>
        </section>

        <!-- Initial Empty State -->
        <div *ngIf="!descriptorResult && !loading" class="card p-4 text-center text-muted mb-4">
          Paste a descriptor or try the sample.
        </div>

        <section *ngIf="descriptorResult && !loading" class="card mb-4">
          <div class="card-header">
            <h4 class="h5 mb-0">Result <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h4>
          </div>
          <div class="card-body">
            <div class="row g-3 mb-3">
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Validity</div>
                <span class="badge" [ngClass]="descriptorResult.is_valid ? 'badge-success' : 'badge-danger'">
                  {{ descriptorResult.is_valid ? 'Valid' : 'Not valid' }}
                </span>
              </div>
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Type</div>
                <div class="fw-bold">{{ descriptorResult.script_type }}</div>
              </div>
              <div class="col-sm-4 col-12">
                <div class="text-muted small">Checksum</div>
                <div class="font-monospace small text-break">{{ descriptorResult.checksum }}</div>
              </div>
            </div>
            <p *ngIf="descriptorResult.derivation_note">{{ descriptorResult.derivation_note }}</p>
            <ul class="text-break"><li *ngFor="let sample of descriptorResult.derived_samples">
              Index {{ sample.index }}<span *ngIf="sample.branch !== undefined">, branch {{ sample.branch }}</span>:
              <a [href]="addressHref(sample.address)" class="font-monospace">{{ sample.address }}</a>
              <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ml-2" (click)="copyText(sample.address)">Copy</button>
              <br>Script: <code>{{ sample.script_pub_key }}</code>
            </li></ul>
          </div>
        </section>
      </div>

      <!-- PSBT Tab -->
      <div *ngIf="activeTab === 'psbt'">
        <section class="card mb-4">
          <div class="card-header d-flex justify-content-between align-items-center flex-wrap" style="gap: 0.5rem;">
            <h2 class="h5 mb-0">PSBT (hex or base64) <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
            <div class="d-flex" style="gap: 0.5rem;">
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSamplePsbt()">Try sample</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!psbtInput && !psbtResult && !loadError" (click)="clearCurrentTab()">Clear</button>
            </div>
          </div>
          <div class="card-body">
            <div class="mb-3">
              <label for="psbt-input" class="form-label small text-muted">PSBT Payload</label>
              <textarea
                id="psbt-input"
                class="form-control font-monospace"
                rows="4"
                [attr.aria-describedby]="loadError ? 'workbench-load-error' : null"
                [(ngModel)]="psbtInput" (ngModelChange)="invalidateResults()"
                placeholder="Paste PSBT hex or base64..."
              ></textarea>
            </div>
            <button class="btn btn-primary" [disabled]="loading || !psbtInput.trim()" (click)="inspectPsbt()">Inspect</button>
          </div>
        </section>

        <!-- Initial Empty State -->
        <div *ngIf="!psbtResult && !loading" class="card p-4 text-center text-muted mb-4">
          Paste a PSBT or try the sample.
        </div>

        <section *ngIf="psbtResult && !loading" class="card mb-4">
          <div class="card-header">
            <h4 class="h5 mb-0">PSBT Inspection Result <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h4>
          </div>
          <div class="card-body">
            <div class="row g-3">
              <div class="col-sm-3 col-6">
                <div class="text-muted small">Inputs</div>
                <div class="h5 mb-0">{{ psbtResult.input_count }}</div>
              </div>
              <div class="col-sm-3 col-6">
                <div class="text-muted small">Outputs</div>
                <div class="h5 mb-0">{{ psbtResult.output_count }}</div>
              </div>
              <div class="col-sm-3 col-6">
                <div class="text-muted small">Fee (sats)</div>
                <div class="h5 mb-0">{{ psbtResult.total_fee_sats === null ? 'Unknown' : (psbtResult.total_fee_sats | number) }}</div>
              </div>
              <div class="col-sm-3 col-6">
                <div class="text-muted small">Status</div>
                <span class="badge" [ngClass]="psbtResult.is_complete ? 'badge-success' : 'badge-warning'">
                  {{ psbtResult.is_complete ? 'Final scripts present' : 'Final scripts incomplete' }}
                </span>
              </div>
            </div>
            <p class="mt-3">{{ psbtResult.completion_scope }}</p>
            <p>Chain validation: Not evaluated</p>
            <ul><li *ngFor="let warning of psbtResult.warnings">{{ warning }}</li></ul>
          </div>
        </section>
      </div>
      <section *ngIf="activeTab === 'transaction'" class="card p-4 mb-4">
        <div class="d-flex justify-content-between align-items-center flex-wrap mb-2" style="gap: 0.5rem;">
          <h2 class="h5 mb-0">Check a transaction input <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
          <div class="d-flex" style="gap: 0.5rem;">
            <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleTransaction()">Try sample</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!transactionInput && !transactionResult && !loadError" (click)="clearCurrentTab()">Clear</button>
          </div>
        </div>
        <label for="transaction-context-hex">Signed transaction hex</label>
        <textarea id="transaction-context-hex" class="form-control font-monospace" rows="5" [attr.aria-describedby]="loadError ? 'workbench-load-error' : null" [(ngModel)]="transactionInput" (ngModelChange)="invalidateResults()"></textarea>
        <label for="transaction-context-index" class="mt-3">Input index (zero-based)</label>
        <input id="transaction-context-index" type="number" min="0" max="31" class="form-control" [(ngModel)]="transactionIndex" (ngModelChange)="invalidateResults()">
        <button class="btn btn-primary mt-3" [disabled]="loading || !transactionInput.trim()" (click)="verifyTransaction()">Check input</button>
        <p class="mt-3 small text-muted">Runs one input against its previous output. It does not sign, broadcast, or establish present spendability.</p>
        <div *ngIf="transactionResult"><h3 class="h6">{{transactionResult.results[0].script_valid ? 'Selected input script passed' : 'Selected input script failed'}}</h3><p>{{transactionResult.scope}}</p><p *ngIf="transactionResult.results[0].error" role="alert">{{transactionResult.results[0].error}}</p><pre>{{transactionResult | json}}</pre></div>
      </section>
      <section *ngIf="activeTab === 'simulate'" class="card p-4 mb-4">
        <div class="d-flex justify-content-between align-items-center flex-wrap mb-2" style="gap: 0.5rem;">
          <h2 class="h5 mb-0">Stack trace <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
          <div class="d-flex" style="gap: 0.5rem;">
            <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleSimulation()">Try sample</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!simulateScriptInput && !witnessInput && !simulationResult && !loadError" (click)="clearCurrentTab()">Clear</button>
          </div>
        </div>
        <label for="execution-script">Script hex</label>
        <input id="execution-script" class="form-control font-monospace" [attr.aria-describedby]="loadError ? 'workbench-load-error' : null" [(ngModel)]="simulateScriptInput" (ngModelChange)="invalidateResults()">
        <label for="execution-witness" class="mt-3">Initial stack items (one hexadecimal item per line)</label>
        <textarea id="execution-witness" class="form-control font-monospace" [(ngModel)]="witnessInput" (ngModelChange)="invalidateResults()"></textarea>
        <button class="btn btn-primary mt-3" [disabled]="loading || !simulateScriptInput.trim()" (click)="simulate()">Run</button>
        <p class="mt-3">Standalone legacy stack tracing. Signatures, timelocks and wrapped output programs require transaction context and are rejected by this form.</p>
        <div *ngIf="simulationResult" class="mt-3">
          <p>{{ simulationResult.scope }}</p>
          <p>{{ !simulationResult.completed ? 'Trace stopped at its resource limit' : simulationResult.script_succeeded ? 'Standalone script returned true' : 'Standalone script failed' }}</p>
          <p *ngIf="simulationResult.error" class="text-danger">{{ simulationResult.error }}</p>
        </div>
        <ol *ngIf="simulationResult"><li *ngFor="let step of simulationResult.steps"><code>{{ step.opcode }}</code>: [{{ step.stack_before.join(', ') }}] → [{{ step.stack_after.join(', ') }}] <span>{{ step.description }}</span></li></ol>
      </section>
      <section *ngIf="activeTab === 'miniscript'" class="card p-4 mb-4">
        <div class="d-flex justify-content-between align-items-center flex-wrap mb-2" style="gap: 0.5rem;">
          <h2 class="h5 mb-0">Miniscript policy <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
          <div class="d-flex" style="gap: 0.5rem;">
            <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleMiniscript()">Try sample</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!policyInput && !compileResult && !loadError" (click)="clearCurrentTab()">Clear</button>
          </div>
        </div>
        <label for="miniscript-policy">Policy using public keys</label>
        <textarea id="miniscript-policy" class="form-control font-monospace" [attr.aria-describedby]="loadError ? 'workbench-load-error' : null" [(ngModel)]="policyInput" (ngModelChange)="invalidateResults()"></textarea>
        <button class="btn btn-primary mt-3" [disabled]="loading || !policyInput.trim()" (click)="compile()">Compile</button>
        <div *ngIf="compileResult" class="text-break mt-3">
          <p>Miniscript: <code>{{ compileResult.miniscript }}</code> <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ml-1" (click)="copyText(compileResult.miniscript)">Copy</button></p>
          <p>Descriptor: <code>{{ compileResult.descriptor }}</code> <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ml-1" (click)="copyText(compileResult.descriptor)">Copy</button></p>
          <p>Script hex: <code>{{ compileResult.script_hex }}</code> <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ml-1" (click)="copyText(compileResult.script_hex)">Copy</button></p>
          <p>Maximum witness size: {{ compileResult.max_witness_size }} bytes</p>
          <p>Worst-case satisfaction weight: {{ compileResult.worst_case_satisfaction_weight }} WU</p>
          <p>{{ compileResult.scope }}</p>
        </div>
      </section>
      <section *ngIf="activeTab === 'taproot'" class="card p-4 mb-4">
        <div class="d-flex justify-content-between align-items-center flex-wrap mb-2" style="gap: 0.5rem;">
          <h2 class="h5 mb-0">Taproot tree <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
          <div class="d-flex" style="gap: 0.5rem;">
            <button type="button" class="btn btn-sm btn-outline-secondary" (click)="loadSampleTaproot()">Try sample</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="!taprootDescriptorInput && !descriptorResult && !loadError" (click)="clearCurrentTab()">Clear</button>
          </div>
        </div>
        <label for="taproot-descriptor">Public tr(...) descriptor</label>
        <textarea id="taproot-descriptor" class="form-control font-monospace" [attr.aria-describedby]="loadError ? 'workbench-load-error' : null" [(ngModel)]="taprootDescriptorInput" (ngModelChange)="invalidateResults()"></textarea>
        <button class="btn btn-primary mt-3" [disabled]="loading || !taprootDescriptorInput.trim()" (click)="parseTaprootDescriptor()">Inspect</button>
        <p class="mt-3">Derived addresses come from Bitcoin Core. Tree commitments are computed independently and compared with the derived output.</p>
        <div *ngIf="descriptorResult" class="text-break"><p>{{ descriptorResult.script_type }} · {{ descriptorResult.is_valid ? 'Valid descriptor' : 'Invalid' }}</p>
          <p *ngFor="let sample of descriptorResult.derived_samples">
            <a [href]="addressHref(sample.address)" class="font-monospace">{{ sample.address }}</a>
            <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-1 ml-2" (click)="copyText(sample.address)">Copy</button>
            <br><code>{{ sample.script_pub_key }}</code>
          </p>
          <p *ngIf="descriptorResult.taproot_tree_note">{{ descriptorResult.taproot_tree_note }}</p>
          <section *ngFor="let tree of descriptorResult.taproot_trees" class="border rounded p-3 mt-3">
            <h3 class="h6">Branch {{ tree.branch }}, derivation index {{ tree.index }}</h3>
            <p>Internal key: <code>{{ tree.internal_key }}</code></p>
            <p>Output key: <code>{{ tree.output_key }}</code></p>
            <p>Merkle root: <code>{{ tree.merkle_root || 'Key path only; no script tree' }}</code></p>
            <ol><li *ngFor="let leaf of tree.leaves" class="mb-3">
              <p>Leaf depth {{ leaf.depth }} · {{ leaf.commitment_verified ? 'Control-block commitment verified' : 'Not verified' }}</p>
              <p>Miniscript: <code>{{ leaf.miniscript }}</code></p>
              <p>Leaf hash: <code>{{ leaf.leaf_hash }}</code></p>
              <details><summary>Script and control block</summary><p><code>{{ leaf.script_hex }}</code></p><p><code>{{ leaf.control_block }}</code></p></details>
            </li></ol>
            <p>{{ tree.scope }}</p>
          </section>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .intelligence-page { padding-top: 2rem; padding-bottom: 4rem; }
    .page-header { margin-bottom: 2rem; }
    .title-row { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .badge {
      display: inline-block; padding: 0.35em 0.65em; font-size: 0.75em;
      font-weight: 700; line-height: 1; text-align: center; white-space: nowrap;
      vertical-align: baseline; border-radius: 0.25rem;
    }
    .badge-primary { background-color: var(--bs-primary, #0d6efd); color: #fff; }
    .badge-success { background-color: var(--bs-success, #198754); color: #fff; }
    .badge-warning { background-color: var(--bs-warning, #ffc107); color: #000; }
    .badge-danger { background-color: var(--bs-danger, #dc3545); color: #fff; }
    .bg-dark-subtle { background-color: var(--bs-dark-bg-subtle, rgba(255,255,255,0.05)); }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .workbench-tabs { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: thin; }
    .workbench-tabs .nav-link { white-space: nowrap; }
  `],
})
export class ScriptWorkbenchComponent implements OnInit, OnDestroy {
  activeTab = 'script';
  readonly extraTabs = [{ id: 'transaction', label: 'Input check' }, { id: 'simulate', label: 'Stack trace' }, { id: 'miniscript', label: 'Miniscript' }, { id: 'taproot', label: 'Taproot tree' }];
  scriptInput = '';
  simulateScriptInput = '';
  descriptorInput = '';
  taprootDescriptorInput = '';
  psbtInput = '';
  witnessInput = '';
  policyInput = '';
  transactionInput = '';
  transactionIndex = 0;
  transactionResult: any = null;
  loading = false;
  loadError: string | null = null;
  scriptResult: any = null;
  descriptorResult: any = null;
  psbtResult: any = null;
  simulationResult: any = null;
  compileResult: any = null;
  private revision = 0;
  private pending?: Subscription;
  private networkSubscription?: Subscription;

  constructor(@Inject(IntelligenceApiService) private api: IntelligenceApiService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
    @Inject(StateService) private state: StateService, @Inject(HttpClient) private http: HttpClient) {}

  ngOnInit(): void {
    this.networkSubscription = this.state.networkChanged$.subscribe(() => this.invalidateResults());
  }

  ngOnDestroy(): void {
    this.invalidateResults();
    this.networkSubscription?.unsubscribe();
  }

  invalidateResults(): void {
    this.revision++;
    this.pending?.unsubscribe();
    this.pending = undefined;
    this.scriptResult = this.descriptorResult = this.psbtResult = this.simulationResult = this.compileResult = this.transactionResult = null;
    this.loading = false;
    this.loadError = null;
    this.cdr.markForCheck();
  }

  get isSample(): boolean {
    const t = (v: string) => (v || '').trim();
    switch (this.activeTab) {
      case 'script': return t(this.scriptInput) === SAMPLE_SCRIPT;
      case 'descriptor': return t(this.descriptorInput) === SAMPLE_DESCRIPTOR;
      case 'psbt': return t(this.psbtInput) === SAMPLE_PSBT;
      case 'transaction': return t(this.transactionInput) === SAMPLE_TRANSACTION && Number(this.transactionIndex) === 0;
      case 'simulate': return t(this.simulateScriptInput) === SAMPLE_SIM_SCRIPT && t(this.witnessInput) === SAMPLE_WITNESS;
      case 'miniscript': return t(this.policyInput) === SAMPLE_MINISCRIPT;
      case 'taproot': return t(this.taprootDescriptorInput) === SAMPLE_TAPROOT;
      default: return false;
    }
  }

  selectTab(tab: string): void { this.invalidateResults(); this.activeTab = tab; }

  loadSampleScript(): void {
    this.invalidateResults();
    this.scriptInput = SAMPLE_SCRIPT;
  }
  loadSampleDescriptor(): void {
    this.invalidateResults();
    this.descriptorInput = SAMPLE_DESCRIPTOR;
  }
  loadSamplePsbt(): void {
    this.invalidateResults();
    // Unsigned offline example with no UTXO data; its fee is unknown.
    this.psbtInput = SAMPLE_PSBT;
  }
  get loadingLabel(): string {
    return 'Loading…';
  }

  clearCurrentTab(): void {
    this.invalidateResults();
    switch (this.activeTab) {
      case 'script': this.scriptInput = ''; break;
      case 'descriptor': this.descriptorInput = ''; break;
      case 'psbt': this.psbtInput = ''; break;
      case 'transaction': this.transactionInput = ''; this.transactionIndex = 0; break;
      case 'simulate': this.simulateScriptInput = ''; this.witnessInput = ''; break;
      case 'miniscript': this.policyInput = ''; break;
      case 'taproot': this.taprootDescriptorInput = ''; break;
    }
  }

  loadSampleTransaction(): void {
    this.invalidateResults();
    // Real Bitcoin mainnet spend transaction (Block 170, txid f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16).
    this.transactionInput = SAMPLE_TRANSACTION;
    this.transactionIndex = 0;
  }
  loadSampleSimulation(): void {
    this.invalidateResults();
    // OP_ADD OP_5 OP_EQUAL with stack items 2 and 3.
    this.simulateScriptInput = SAMPLE_SIM_SCRIPT;
    this.witnessInput = SAMPLE_WITNESS;
  }
  loadSampleMiniscript(): void {
    this.invalidateResults();
    this.policyInput = SAMPLE_MINISCRIPT;
  }
  loadSampleTaproot(): void {
    this.invalidateResults();
    this.taprootDescriptorInput = SAMPLE_TAPROOT;
  }
  addressHref(address: string): string {
    const net = this.state.network || '';
    const prefix = net && net !== this.state.env?.ROOT_NETWORK ? `/${net}` : '';
    return `${prefix}/address/${encodeURIComponent(address)}`;
  }
  copyText(value: string): void {
    if (value && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).catch(() => undefined);
    }
  }

  private request(source: Observable<any>, accept: (result: any) => void): void {
    this.invalidateResults();
    const revision = this.revision;
    this.loading = true;
    this.pending = source.subscribe({
      next: result => {
        if (revision !== this.revision) return;
        accept(result);
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        if (revision !== this.revision) return;
        this.invalidateResults();
        this.loadError = loadFailureMessage(classifyLoadFailure(error));
        this.cdr.markForCheck();
      },
    });
  }
  analyzeScript(): void {
    if (!this.scriptInput.trim()) { this.invalidateResults(); return; }
    this.request(this.api.analyzeScript$(this.scriptInput.trim()), result => this.scriptResult = result);
  }
  parseDescriptor(): void {
    if (!this.descriptorInput.trim()) { this.invalidateResults(); return; }
    this.request(this.api.parseDescriptor$(this.descriptorInput.trim()), result => this.descriptorResult = result);
  }
  parseTaprootDescriptor(): void {
    if (!this.taprootDescriptorInput.trim()) { this.invalidateResults(); return; }
    if (!this.taprootDescriptorInput.trim().startsWith('tr(')) {
      this.invalidateResults(); this.loadError = 'Enter a public tr(...) descriptor.'; return;
    }
    this.request(this.api.parseDescriptor$(this.taprootDescriptorInput.trim()), result => this.descriptorResult = result);
  }
  inspectPsbt(): void {
    if (!this.psbtInput.trim()) { this.invalidateResults(); return; }
    this.request(this.api.analyzePsbt$(this.psbtInput.trim()), result => this.psbtResult = result);
  }
  verifyTransaction(): void {
    this.invalidateResults();
    const network = this.state.network || this.state.env.ROOT_NETWORK || 'mainnet';
    const prefix = !this.state.network || this.state.network === this.state.env.ROOT_NETWORK ? '' : '/' + this.state.network;
    this.request(this.http.post(prefix + '/api/v1/intelligence/workbench/transaction/verify', { transaction_hex: this.transactionInput.trim(), input_index: this.transactionIndex }), result => {
      if (result?.source?.network !== network || !Array.isArray(result.results) || result.results.length !== 1 || typeof result.results[0]?.script_valid !== 'boolean' || result.whole_transaction_valid !== null || result.spendable_now !== null) {
        this.loadError = 'Not available right now.';
        return;
      }
      this.transactionResult = result;
    });
  }
  simulate(): void {
    const hex = this.simulateScriptInput.trim() || this.scriptInput.trim();
    if (!hex) { this.invalidateResults(); return; }
    this.request(this.http.post('/api/v1/intelligence/workbench/script/simulate', {
      script_hex: hex, witness: this.witnessInput.trim() ? this.witnessInput.trim().split(/\r?\n/).map(item => item.trim()) : [],
    }), result => this.simulationResult = result);
  }
  compile(): void {
    if (!this.policyInput.trim()) { this.invalidateResults(); return; }
    this.request(this.http.post('/api/v1/intelligence/workbench/miniscript/compile', { policy: this.policyInput.trim() }), result => this.compileResult = result);
  }
}
