import { Component, Inject, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { Observable, Subscription } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { IntelligenceApiService } from './intelligence-api.service';
import { RuleTreeComponent } from './rule-tree.component';
import { holdsSecret, lockName, Pasted, Rule, rulesOf, whatIs } from './script-words';

const EXAMPLES = [
  { id: 'transaction', name: $localize`:@@mempool.code.ex-first:The first Bitcoin payment`, icon: 'M4 12h13M12 6l6 6-6 6M21 5v14' },
  { id: 'miniscript', name: $localize`:@@mempool.code.ex-backup:A key with a backup`, icon: 'M10 7a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0Zm0 0h11v3M17 7v3M10 17a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0Zm0 0h11v3M17 17v3' },
  { id: 'taproot', name: $localize`:@@mempool.code.ex-three:Three ways to spend`, icon: 'M12 21V11M12 11 5 4M12 11V3M12 11l7-7' },
  { id: 'descriptor', name: $localize`:@@mempool.code.ex-wallet:A wallet`, icon: 'M4 7h15v13H4zM4 7l11-4v4M15 12h4v3h-4z' },
  { id: 'psbt', name: $localize`:@@mempool.code.ex-sign:A payment to sign`, icon: 'M5 3h9l5 5v13H5zM14 3v5h5M8 17c2-4 3-4 3-1s2 1 4 0' },
  { id: 'script', name: $localize`:@@mempool.code.ex-lock:A lock on coins`, icon: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4M12 15v2' },
  { id: 'simulate', name: $localize`:@@mempool.code.ex-sum:2 + 3 = 5, in script`, icon: 'M4 8h6M7 5v6M14 6h6M14 10h6M4 18h6M15 15l4 6M19 15l-4 6' },
];
const FIELDS: Record<string, 'scriptInput' | 'simulateScriptInput' | 'descriptorInput' | 'taprootDescriptorInput' | 'psbtInput' | 'policyInput' | 'transactionInput'> = {
  script: 'scriptInput', simulate: 'simulateScriptInput', descriptor: 'descriptorInput', taproot: 'taprootDescriptorInput', psbt: 'psbtInput', miniscript: 'policyInput', transaction: 'transactionInput',
};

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
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe, RuleTreeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <h1 i18n="@@mempool.code.title">What does this code do?</h1>

      <section class="panel">
        <form (ngSubmit)="explain()">
          <label for="workbench-input">{{ activeTab === 'simulate' ? w.runLabel : w.paste }}</label>
          <textarea id="workbench-input" class="code" name="code" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" [attr.aria-describedby]="loadError ? 'workbench-load-error' : null" [ngModel]="text" (ngModelChange)="paste($event)"></textarea>
          <ng-container *ngIf="activeTab === 'simulate'">
            <label for="execution-witness" i18n="@@mempool.code.start-with">Start with (one hex value per line)</label>
            <textarea id="execution-witness" class="code" name="start" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="witnessInput" (ngModelChange)="invalidateResults()"></textarea>
          </ng-container>
          <ng-container *ngIf="activeTab === 'transaction' && text">
            <label for="transaction-context-index" i18n="@@mempool.code.which-coin">Which coin it spends (0 is the first)</label>
            <input id="transaction-context-index" class="code" name="index" type="number" inputmode="numeric" min="0" max="31" [(ngModel)]="transactionIndex" (ngModelChange)="invalidateResults()">
          </ng-container>
          <div class="hint" role="status">
            <ng-container [ngSwitch]="pasted">
              <span *ngSwitchCase="'secret'" class="bad" i18n="@@mempool.code.secret-warning">This holds a private key or secret words. Never paste it anywhere. We did not send it.</span>
              <a *ngSwitchCase="'txid'" class="btn btn-primary" [routerLink]="['/tx' | relativeUrl, text.trim()]" i18n="@@mempool.code.open-payment-id">This is a payment ID. Open it</a>
              <a *ngSwitchCase="'address'" class="btn btn-primary" [routerLink]="['/address' | relativeUrl, text.trim()]" i18n="@@mempool.code.open-address">This is an address. Open it</a>
              <span *ngSwitchCase="null">{{ text ? w.unknownCode : '' }}</span>
              <span *ngSwitchDefault>{{ kindName }} <span *ngIf="isSample" class="u-sample-badge">{{ activeTab === 'transaction' ? w.real : w.sample }}</span></span>
            </ng-container>
          </div>
          <div class="go">
            <button type="submit" class="btn btn-primary" *ngIf="pasted !== 'txid' && pasted !== 'address'" [disabled]="loading || !ready">{{ loading ? loadingLabel : activeTab === 'simulate' ? w.run : w.explain }}</button>
            <button type="button" class="btn btn-outline-secondary" *ngIf="text" (click)="startOver()" i18n="@@mempool.code.clear">Clear</button>
          </div>
        </form>
      </section>

      <section class="examples" *ngIf="!hasResult && !loading && !text" aria-labelledby="workbench-examples">
        <h2 id="workbench-examples" i18n="@@mempool.code.or-see">Or see one</h2>
        <ul><li *ngFor="let e of examples"><button type="button" (click)="show(e.id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="e.icon" /></svg><span>{{ e.name }}</span></button></li></ul>
      </section>

      <section class="panel" *ngIf="loadError" id="workbench-load-error" role="alert">
        <div class="verdict quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.500v.01" /></svg></div>
        <h2>{{ loadError }}</h2>
        <button type="button" class="btn btn-outline-primary" *ngIf="ready" (click)="explain()" i18n="@@mempool.code.try-again">Try again</button>
      </section>

      <section class="panel" *ngIf="activeTab === 'script' && scriptResult as r" role="status">
        <h2>{{ lock(r.script_type) }}</h2>
        <ol class="ops" i18n-aria-label="@@mempool.code.steps" aria-label="The script, step by step"><li *ngFor="let op of words(r.asm)" [class.op]="op.op" [attr.title]="op.full">{{ op.text }}</li></ol>
        <button type="button" class="btn btn-outline-primary" (click)="runThis()" i18n="@@mempool.code.run-steps">Run it step by step</button>
        <details>
          <summary i18n="@@mempool.code.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.code.type">Type</dt><dd>{{ r.script_type }}</dd>
            <dt i18n="@@mempool.code.commands">Commands counted</dt><dd>{{ r.op_count }}</dd>
            <dt i18n="@@mempool.code.relay">Will nodes pass it on?</dt><dd>{{ r.is_standard === null ? w.notEvaluated : r.is_standard ? w.yes : w.notDefault }}</dd>
            <dt i18n="@@mempool.code.full-script">Full script</dt><dd>{{ r.asm }}</dd>
            <dt i18n="@@mempool.code.checked">What was checked</dt><dd>{{ r.analysis_scope }}</dd>
            <ng-container *ngFor="let warning of r.malleability_warnings"><dt i18n="@@mempool.code.note">Note</dt><dd>{{ warning }}</dd></ng-container>
          </dl>
        </details>
      </section>

      <section class="panel" *ngIf="activeTab === 'transaction' && transactionResult as r" role="status">
        <ng-container *ngIf="r.results[0].script_valid"><div class="verdict good"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg></div><h2 i18n="@@mempool.code.fits">The signature fits</h2></ng-container>
        <ng-container *ngIf="!r.results[0].script_valid"><div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div><h2 i18n="@@mempool.code.not-fits">The signature does not fit</h2></ng-container>
        <p class="amount" *ngIf="r.previous_outputs?.[transactionIndex]?.amount_sats as sats"><img src="/resources/universe/chains/bitcoin.svg" width="36" height="36" alt="">{{ sats / 100000000 | number: '1.0-8' }} BTC</p>
        <p i18n="@@mempool.code.still-spent">This does not mean the coin can still be spent.</p>
        <a class="btn btn-outline-primary" *ngIf="r.txid" [routerLink]="['/tx' | relativeUrl, r.txid]" i18n="@@mempool.code.open-payment">Open the payment</a>
        <details>
          <summary i18n="@@mempool.code.details">Details</summary>
          <dl>
            <ng-container *ngIf="r.results[0].error"><dt i18n="@@mempool.code.reason">Reason</dt><dd>{{ r.results[0].error }}</dd></ng-container>
            <ng-container *ngIf="r.txid"><dt i18n="@@mempool.code.payment-id">Payment ID</dt><dd>{{ r.txid }}</dd></ng-container>
            <dt i18n="@@mempool.code.checked">What was checked</dt><dd>{{ r.scope }}</dd>
            <ng-container *ngIf="r.engine"><dt i18n="@@mempool.code.checked-with">Checked with</dt><dd>{{ r.engine }}</dd></ng-container>
          </dl>
        </details>
      </section>

      <section class="panel" *ngIf="activeTab === 'simulate' && simulationResult as r" role="status">
        <ng-container *ngIf="r.completed && r.script_succeeded"><div class="verdict good"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg></div><h2 i18n="@@mempool.code.ends-yes">It ends in yes</h2></ng-container>
        <ng-container *ngIf="r.completed && !r.script_succeeded"><div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div><h2 i18n="@@mempool.code.ends-no">It ends in no</h2></ng-container>
        <ng-container *ngIf="!r.completed"><div class="verdict quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.500v.01" /></svg></div><h2 i18n="@@mempool.code.too-long">Too long to finish</h2></ng-container>
        <p *ngIf="r.error">{{ r.error }}</p>
        <ol class="steps" *ngIf="r.steps?.length">
          <li><span i18n="@@mempool.code.start">Start</span><span class="stack"><b *ngFor="let item of r.steps[0].stack_before" [attr.title]="item">{{ short(item) }}</b><i *ngIf="!r.steps[0].stack_before.length" i18n="@@mempool.code.empty">Empty</i></span></li>
          <li *ngFor="let step of r.steps"><span>{{ opName(step.opcode) }}</span><span class="stack"><b *ngFor="let item of step.stack_after" [attr.title]="item">{{ short(item) }}</b><i *ngIf="!step.stack_after.length" i18n="@@mempool.code.empty">Empty</i></span></li>
        </ol>
        <details><summary i18n="@@mempool.code.details">Details</summary><dl><dt i18n="@@mempool.code.checked">What was checked</dt><dd>{{ r.scope }}</dd><ng-container *ngIf="r.engine"><dt i18n="@@mempool.code.run-with">Run with</dt><dd>{{ r.engine }}</dd></ng-container></dl></details>
      </section>

      <section class="panel" *ngIf="activeTab === 'psbt' && psbtResult as r" role="status">
        <h2>{{ r.is_complete ? w.signed : w.needsSigning }}</h2>
        <ul class="facts">
          <li><strong>{{ r.input_count }}</strong><span>{{ r.input_count === 1 ? w.coinIn : w.coinsIn }}</span></li>
          <li><strong>{{ r.output_count }}</strong><span>{{ r.output_count === 1 ? w.paymentOut : w.paymentsOut }}</span></li>
          <li><strong>{{ r.total_fee_sats === null ? w.unknown : (r.total_fee_sats | number) + ' sats' }}</strong><span i18n="@@mempool.code.fee">Fee</span></li>
        </ul>
        <a class="btn btn-outline-primary" [routerLink]="'/tools/psbt' | relativeUrl" i18n="@@mempool.code.check-before">Check a payment before you sign</a>
        <details>
          <summary i18n="@@mempool.code.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.code.signing">Signing</dt><dd>{{ r.completion_scope }}</dd>
            <dt i18n="@@mempool.code.checked-network">Checked with the network</dt><dd i18n="@@mempool.code.not-evaluated">Not evaluated</dd>
            <ng-container *ngFor="let warning of r.warnings"><dt i18n="@@mempool.code.note">Note</dt><dd>{{ warning }}</dd></ng-container>
          </dl>
        </details>
      </section>

      <section class="panel" *ngIf="activeTab === 'miniscript' && compileResult as r" role="status">
        <h2 i18n="@@mempool.code.who">Who can spend</h2>
        <app-rule-tree *ngIf="picture as tree" [rule]="tree"></app-rule-tree>
        <button type="button" class="btn btn-outline-primary" (click)="copyText(r.descriptor)">{{ copied === r.descriptor ? w.copied : w.copyWallet }}</button>
        <details>
          <summary i18n="@@mempool.code.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.code.descriptor">Descriptor</dt><dd>{{ r.descriptor }}</dd>
            <dt>Miniscript</dt><dd>{{ r.miniscript }}</dd>
            <dt>Script</dt><dd>{{ r.script_hex }}</dd>
            <dt i18n="@@mempool.code.largest">Largest unlock</dt><dd i18n="@@mempool.code.size">{{ r.max_witness_size }} bytes, {{ r.worst_case_satisfaction_weight }} weight units</dd>
            <dt i18n="@@mempool.code.checked">What was checked</dt><dd>{{ r.scope }}</dd>
          </dl>
        </details>
      </section>

      <section class="panel" *ngIf="(activeTab === 'descriptor' || activeTab === 'taproot') && descriptorResult as r" role="status">
        <ng-container *ngIf="!r.is_valid"><div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div><h2 i18n="@@mempool.code.not-valid">Not a valid wallet code</h2></ng-container>
        <ng-container *ngIf="r.is_valid">
          <h2>{{ lock(r.script_type) }}</h2>
          <app-rule-tree *ngIf="picture as tree" [rule]="tree"></app-rule-tree>
          <ul class="addresses" *ngIf="r.derived_samples?.length">
            <li *ngFor="let sample of r.derived_samples"><a [href]="addressHref(sample.address)">{{ sample.address }}</a><button type="button" class="btn btn-outline-secondary" (click)="copyText(sample.address)" [attr.aria-label]="w.copy + ' ' + sample.address">{{ copied === sample.address ? w.copied : w.copy }}</button></li>
          </ul>
        </ng-container>
        <details>
          <summary i18n="@@mempool.code.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.code.type">Type</dt><dd>{{ r.script_type }}</dd>
            <ng-container *ngIf="r.checksum"><dt i18n="@@mempool.code.checksum">Checksum</dt><dd>{{ r.checksum }}</dd></ng-container>
            <ng-container *ngIf="r.derivation_note"><dt i18n="@@mempool.code.note">Note</dt><dd>{{ r.derivation_note }}</dd></ng-container>
            <ng-container *ngFor="let sample of r.derived_samples"><dt>Script {{ sample.index }}<span *ngIf="sample.branch !== undefined">, branch {{ sample.branch }}</span></dt><dd>{{ sample.script_pub_key }}</dd></ng-container>
            <ng-container *ngIf="r.taproot_tree_note"><dt i18n="@@mempool.code.note">Note</dt><dd>{{ r.taproot_tree_note }}</dd></ng-container>
            <ng-container *ngFor="let tree of r.taproot_trees">
              <dt>Branch {{ tree.branch }}, index {{ tree.index }}</dt><dd>{{ tree.scope }}</dd>
              <dt i18n="@@mempool.code.inner">Inner key</dt><dd>{{ tree.internal_key }}</dd>
              <dt i18n="@@mempool.code.outer">Outer key</dt><dd>{{ tree.output_key }}</dd>
              <dt i18n="@@mempool.code.root">Tree root</dt><dd>{{ tree.merkle_root || w.noTree }}</dd>
              <ng-container *ngFor="let leaf of tree.leaves; index as i">
                <dt>Path {{ i + 1 }}, depth {{ leaf.depth }}: {{ leaf.commitment_verified ? 'verified' : 'not verified' }}</dt>
                <dd><div>{{ leaf.miniscript }}</div><div>Leaf hash {{ leaf.leaf_hash }}</div><div>Script {{ leaf.script_hex }}</div><div>Control block {{ leaf.control_block }}</div></dd>
              </ng-container>
            </ng-container>
          </dl>
        </details>
      </section>
    </div>
  `,
  styles: [`
    .page { padding-bottom: 4rem; padding-top: 1.5rem; }
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); font-weight: 700; margin: 0 auto 20px; max-width: 720px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    p { margin: 0; overflow-wrap: anywhere; }
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: 720px; padding: 24px 16px; text-align: center; }
    form { display: grid; gap: 12px; text-align: left; width: 100%; }
    label { font-weight: 700; margin: 0 0 -6px; }
    .code { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); font-family: var(--u-font-mono, monospace); font-size: 1rem; line-height: 1.5; min-height: 48px; overflow-wrap: anywhere; padding: 12px; width: 100%; }
    .code:focus-visible, summary:focus-visible, .examples button:focus-visible, .addresses a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .hint { font-weight: 600; text-align: center; }
    .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
    .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; white-space: normal; }
    .btn + .btn { margin-left: 0; }
    .examples { margin: 24px auto 0; max-width: 720px; }
    .examples ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); list-style: none; margin: 12px 0 0; padding: 0; }
    .examples button { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; font-weight: 600; gap: 8px; height: 100%; justify-content: center; min-height: 120px; padding: 12px; text-align: center; width: 100%; }
    .examples button:hover { border-color: var(--u-brand); }
    .examples svg { fill: none; height: 44px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.6; width: 44px; }
    .verdict { height: 72px; width: 72px; }
    .verdict svg { fill: none; height: 100%; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 100%; }
    .good { color: var(--u-state-proven); }
    .bad { color: var(--u-state-unavailable); }
    .quiet { color: var(--u-text-secondary); }
    .amount { align-items: center; display: flex; font-size: 1.5rem; font-weight: 700; gap: 10px; }
    .ops, .stack { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; list-style: none; margin: 0; max-width: 100%; padding: 0; }
    .ops li, .stack b { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); font-family: var(--u-font-mono, monospace); font-weight: 600; min-height: 40px; padding: 8px 12px; }
    .ops .op { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .steps { display: grid; gap: 8px; list-style: none; margin: 0; max-width: 480px; padding: 0; width: 100%; }
    .steps li { align-items: center; border-bottom: 1px solid var(--u-border); display: grid; gap: 12px; grid-template-columns: minmax(84px, 1fr) 2fr; padding: 8px 0; text-align: left; }
    .steps li > span:first-child { font-weight: 700; overflow-wrap: anywhere; }
    .stack { justify-content: flex-start; }
    .stack i { color: var(--u-text-secondary); font-style: normal; }
    .facts { display: flex; flex-wrap: wrap; gap: 12px 40px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    .facts li { display: grid; }
    .facts strong { font-size: 1.5rem; }
    .addresses { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; width: 100%; }
    .addresses li { align-items: center; display: flex; flex-wrap: wrap; gap: 8px 16px; justify-content: center; }
    .addresses a { align-items: center; color: inherit; display: inline-flex; font-family: var(--u-font-mono, monospace); min-height: 44px; min-width: 0; overflow-wrap: anywhere; text-decoration: underline; }
    details { width: 100%; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; text-decoration: underline; }
    dl { margin: 8px 0 0; text-align: left; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-weight: 600; margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
})
export class ScriptWorkbenchComponent implements OnInit, OnDestroy {
  readonly w = {
    runLabel: $localize`:@@mempool.code.run-label:Script to run (hex)`,
    paste: $localize`:@@mempool.code.paste:Paste any Bitcoin code`,
    unknownCode: $localize`:@@mempool.code.unknown-code:We do not know this code.`,
    real: $localize`:@@mempool.code.real:Real, from 2009`,
    sample: $localize`:@@mempool.code.sample:Sample data`,
    run: $localize`:@@mempool.code.run:Run it`,
    explain: $localize`:@@mempool.code.explain:Explain it`,
    notEvaluated: $localize`:@@mempool.code.not-evaluated:Not evaluated`,
    yes: $localize`:@@mempool.code.yes:Yes`,
    notDefault: $localize`:@@mempool.code.not-default:Not by default`,
    signed: $localize`:@@mempool.code.signed:Signed, not checked with the network`,
    needsSigning: $localize`:@@mempool.code.needs-signing:Still needs signing`,
    coinIn: $localize`:@@mempool.code.coin-in:Coin in`,
    coinsIn: $localize`:@@mempool.code.coins-in:Coins in`,
    paymentOut: $localize`:@@mempool.code.payment-out:Payment out`,
    paymentsOut: $localize`:@@mempool.code.payments-out:Payments out`,
    unknown: $localize`:@@mempool.code.unknown:Unknown`,
    copied: $localize`:@@mempool.code.copied:Copied`,
    copyWallet: $localize`:@@mempool.code.copy-wallet:Copy for a wallet`,
    copy: $localize`:@@mempool.code.copy:Copy`,
    noTree: $localize`:@@mempool.code.no-tree:Key only, no tree`,
  };
  activeTab = 'script';
  readonly examples = EXAMPLES;
  readonly lock = lockName;
  copied = '';
  /** The rules in the box, drawn; read once per answer. */
  picture: Rule | null = null;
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
    this.copied = '';
    this.picture = null;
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

  get text(): string { return this[FIELDS[this.activeTab]]; }
  get pasted(): Pasted | null { return whatIs(this.text); }
  get kindName(): string {
    return { script: $localize`:@@mempool.code.kind-script:A script`, simulate: $localize`:@@mempool.code.kind-script:A script`, descriptor: $localize`:@@mempool.code.kind-wallet:A wallet code`, taproot: $localize`:@@mempool.code.kind-taproot:A Taproot wallet code`, psbt: $localize`:@@mempool.code.ex-sign:A payment to sign`, miniscript: $localize`:@@mempool.code.kind-rules:Spending rules`, transaction: $localize`:@@mempool.code.kind-signed:A signed payment` }[this.activeTab] ?? '';
  }
  get ready(): boolean { const kind = this.pasted; return !!kind && kind in FIELDS && !(this.activeTab === 'simulate' && holdsSecret(this.witnessInput)); }
  get hasResult(): boolean { return !!(this.scriptResult || this.descriptorResult || this.psbtResult || this.simulationResult || this.compileResult || this.transactionResult); }

  /** The box follows what is in it: the right tool is picked from the shape of the code. */
  paste(value: string): void {
    this.invalidateResults();
    const kind = whatIs(value);
    if (kind && kind in FIELDS && kind !== this.activeTab && !(this.activeTab === 'simulate' && kind === 'script')) {
      this[FIELDS[this.activeTab]] = '';
      this.activeTab = kind;
      this.transactionIndex = 0;
    }
    this[FIELDS[this.activeTab]] = value;
  }

  explain(): void {
    if (!this.ready) { return; }
    switch (this.activeTab) {
      case 'script': return this.analyzeScript();
      case 'descriptor': return this.parseDescriptor();
      case 'taproot': return this.parseTaprootDescriptor();
      case 'psbt': return this.inspectPsbt();
      case 'miniscript': return this.compile();
      case 'transaction': return this.verifyTransaction();
      case 'simulate': return this.simulate();
    }
  }

  /** One tap on an example shows its answer. */
  show(id: string): void {
    this.selectTab(id);
    switch (id) {
      case 'script': this.loadSampleScript(); break;
      case 'descriptor': this.loadSampleDescriptor(); break;
      case 'taproot': this.loadSampleTaproot(); break;
      case 'psbt': this.loadSamplePsbt(); break;
      case 'miniscript': this.loadSampleMiniscript(); break;
      case 'transaction': this.loadSampleTransaction(); break;
      case 'simulate': this.loadSampleSimulation(); break;
    }
    this.explain();
  }

  /** Clearing always leads back to the box that takes anything. */
  startOver(): void { this.clearCurrentTab(); if (this.activeTab === 'simulate') { this.activeTab = 'script'; } }

  runThis(): void {
    const script = this.scriptInput.trim();
    this.selectTab('simulate');
    this.simulateScriptInput = script;
    this.witnessInput = '';
  }

  short(value: string): string { return value === '' ? $localize`:@@mempool.code.empty-value:empty` : value.length > 14 ? value.slice(0, 6) + '…' + value.slice(-4) : value; }
  opName(value: string): string { return (value || '').split(' ').slice(1).map(part => this.short(part.replace(/^OP_/, ''))).join(' ') || value; }
  words(asm: string): { text: string; full: string | null; op: boolean }[] {
    return (asm || '').split(/\s+/).filter(Boolean).slice(0, 200).map(word => ({ text: this.short(word.replace(/^OP_/, '')), full: word.length > 14 ? word : null, op: word.startsWith('OP_') }));
  }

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
    return $localize`:@@mempool.code.looking:Looking…`;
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
      navigator.clipboard.writeText(value).then(() => { this.copied = value; this.cdr.markForCheck(); }).catch(() => undefined);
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
        this.picture = rulesOf(this.text);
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
      this.invalidateResults(); this.loadError = $localize`:@@mempool.code.enter-tr:Enter a public tr(...) descriptor.`; return;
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
        this.loadError = $localize`:@@mempool.code.off:Not available right now.`;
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
