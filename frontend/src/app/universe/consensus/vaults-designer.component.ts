import {Subscription} from 'rxjs';
import {
  Component, Optional, Inject, OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { EXAMPLE_HASH } from './vault-example';
import { VaultPathComponent } from './vault-path.component';
import { compileVaultScripts } from './vault-script-template';

const DEMO_HOT_KEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
const DEMO_COLD_KEY = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5';

@Component({
  selector: 'app-vaults-designer',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule, VaultPathComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div
          class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2"
        >
          <h1 class="m-0" i18n="@@mempool.vault-plan.vault-designer">Vault designer</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3" i18n="@@mempool.vault-plan.pick-a-wait-and-two-keys">
          Pick a wait and two keys.
        </p>

        <!-- Navigation Tabs -->
        <nav
          class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle"
        >
          <a class="nav-link" [routerLink]="'/labs/consensus' | relativeUrl"
             i18n="@@mempool.vaults.proposals">Proposals</a
          >
          <a
            class="nav-link"
            [routerLink]="'/labs/consensus/compare' | relativeUrl"
             i18n="@@mempool.vaults.compare">Compare</a
          >
          <a class="nav-link" [routerLink]="'/labs/vaults' | relativeUrl"
             i18n="@@mempool.vaults.vaults">Vaults</a
          >
          <a
            class="nav-link active"
            [routerLink]="'/labs/vaults/designer' | relativeUrl"
             i18n="@@mempool.vaults.designer">Designer</a
          >
          <a
            class="nav-link"
            [routerLink]="'/labs/vaults/simulate' | relativeUrl" [queryParams]="{proposal:targetBip,ctv:templateHash}"
             i18n="@@mempool.common.check">Check</a
          >
        </nav>
      </header>

      <p class="plan" i18n="@@mempool.vaults.plans-only-bitcoin-cannot-enforce">Plans only. Bitcoin cannot enforce these yet, so never lock real coins.</p>

      <p *ngIf="targetBip !== 'bip-119'" class="other">
        <ng-container i18n="@@mempool.vault-plan.this-tool-builds-bip-119-vaults">This tool builds BIP 119 vaults.</ng-container>
        <a [routerLink]="'/labs/vaults/designer' | relativeUrl" i18n="@@mempool.vault-plan.start-one">Start one</a>
      </p>

      <form *ngIf="targetBip === 'bip-119'" (ngSubmit)="compileVault()" class="design">
        <app-vault-path [blocks]="delayBlocks || 0"></app-vault-path>

        <fieldset>
          <legend i18n="@@mempool.vault-plan.wait">Wait</legend>
          <div class="waits">
            <button *ngFor="let w of waits" type="button" [class.on]="delayBlocks === w.blocks" [attr.aria-pressed]="delayBlocks === w.blocks" (click)="delayBlocks = w.blocks; edited()">{{ w.label }}</button>
          </div>
          <label for="delayBlocks" i18n="@@mempool.vault-plan.blocks">Blocks</label>
          <input id="delayBlocks" type="number" inputmode="numeric" class="form-control" [(ngModel)]="delayBlocks" (ngModelChange)="edited()" name="delayBlocks" min="1" max="65535" required />
        </fieldset>

        <fieldset>
          <legend><ng-container i18n="@@mempool.vault-plan.keys">Keys</ng-container>&ngsp;<span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span></legend>
          <label for="hotKey" i18n="@@mempool.vault-plan.everyday-key">Everyday key</label>
          <input id="hotKey" type="text" class="form-control font-monospace" placeholder="02…" autocomplete="off" spellcheck="false" [(ngModel)]="hotKey" (ngModelChange)="edited()" name="hotKey" required />
          <label for="coldKey" i18n="@@mempool.vault-plan.backup-key">Backup key</label>
          <input id="coldKey" type="text" class="form-control font-monospace" placeholder="03…" autocomplete="off" spellcheck="false" [(ngModel)]="coldKey" (ngModelChange)="edited()" name="coldKey" required />
          <label for="vault-template-hash" i18n="@@mempool.vault-plan.withdrawal-hash">Withdrawal hash</label>
          <input id="vault-template-hash" name="templateHash" class="form-control font-monospace" placeholder="64 characters" i18n-placeholder="@@mempool.vault-plan.64-characters" autocomplete="off" spellcheck="false" [(ngModel)]="templateHash" (ngModelChange)="edited()" />
        </fieldset>

        <p *ngIf="error" role="alert" class="text-danger m-0">{{ error }}</p>
        <div class="actions">
          <button type="submit" class="btn btn-primary" [disabled]="!hotKey || !coldKey || !templateHash" i18n="@@mempool.vault-plan.build-vault">Build vault</button>
          <button type="button" class="btn btn-outline-secondary" (click)="loadDemoKeys()" i18n="@@mempool.swap.example">Try an example</button>
        </div>
      </form>

      <section *ngIf="compiled" class="design" aria-live="polite">
        <h2><ng-container i18n="@@mempool.vault-plan.your-vault-plan">Your vault plan</ng-container>&ngsp;<span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span></h2>
        <a [routerLink]="'/labs/vaults/simulate' | relativeUrl" [queryParams]="{proposal:targetBip,ctv:templateHash}" class="btn btn-primary" i18n="@@mempool.vault-plan.test-it">Test it</a>
        <details>
          <summary>Scripts</summary>
          <h3 i18n="@@mempool.vault-plan.vault">Vault</h3>
          <p class="font-monospace text-break">{{ scripts?.vaultScript }}</p>
          <h3 i18n="@@mempool.vault-plan.withdrawal">Withdrawal</h3>
          <p class="font-monospace text-break">{{ scripts?.unvaultScript }}</p>
          <p>{{ scripts?.scope }}</p>
        </details>
      </section>
    </div>
  `,
  styles: [
    `
      .plan { background: var(--u-brand-subtle); border: 1px solid var(--u-brand-border); border-radius: 12px; font-weight: 600; margin: 0 0 16px; padding: 12px 16px; }
      .design { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; display: grid; gap: 20px; margin: 0 0 16px; max-width: 720px; padding: 16px; }
      .design h2 { font-size: 20px; font-weight: 700; margin: 0; }
      .design h3 { font-size: 16px; }
      fieldset { border: 0; margin: 0; min-width: 0; padding: 0; }
      legend { align-items: center; display: flex; float: none; font-size: 18px; font-weight: 700; gap: 10px; line-height: 1.4; margin: 0 0 8px; }
      legend .u-sample-badge { margin: 0; }
      label { color: var(--u-text-secondary); display: block; margin: 12px 0 4px; }
      .form-control { min-height: 48px; }
      .waits { display: flex; flex-wrap: wrap; gap: 8px; }
      .waits button { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-pill); color: var(--u-text-primary); font-weight: 600; min-height: 44px; padding: 0 16px; }
      .waits button.on { background: var(--u-brand-subtle); border-color: var(--u-brand); }
      .waits button:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
      .actions { display: flex; flex-wrap: wrap; gap: 12px; }
      .actions .btn, .design > .btn { min-height: 48px; }
      summary { cursor: pointer; font-weight: 600; min-height: 44px; padding-top: 10px; }
      .other a { align-items: center; display: inline-flex; min-height: 44px; text-decoration: underline; }
      .nav-link {
        color: inherit;
        padding: 0.4rem 0.8rem;
        border-radius: 0.375rem;
      }
      .nav-link.active {
        background-color: var(--u-brand);
        color: var(--u-brand-contrast);
      }
    `,
  ],
})
export class VaultsDesignerComponent implements OnDestroy {
  private context?:Subscription;
  ngOnDestroy():void {this.context?.unsubscribe();this.edited();}
  hotKey = '';
  coldKey = '';
  delayBlocks = 144;
  readonly waits = [{ blocks: 144, label: '1 day' }, { blocks: 288, label: '2 days' }, { blocks: 1008, label: '1 week' }];
  targetBip = 'bip-119';
  compiled = false;
  templateHash = '';
  error: string | null = null;
  scripts: ReturnType<typeof compileVaultScripts> | null = null;
  /** True while any part of the example is still in place, so the scripts read as sample output. */
  get isSample(): boolean { return this.hotKey === DEMO_HOT_KEY || this.coldKey === DEMO_COLD_KEY || this.templateHash === EXAMPLE_HASH; }
  edited(): void {
    this.compiled = false;
    this.scripts = null;
    this.error = null;
  }

  constructor(private cd: ChangeDetectorRef,@Optional() @Inject(ActivatedRoute) route?:ActivatedRoute) {this.context=route?.queryParamMap.subscribe(params=>{this.edited();this.targetBip='bip-119';this.delayBlocks=144;this.templateHash='';const proposal=params.get('proposal'),delay=params.get('delay');if(proposal){if(!['bip-119','bip-347','bip-443'].includes(proposal)){this.error='Unsupported proposal context.';return;}this.targetBip=proposal;}if(delay!==null){const value=Number(delay);if(!/^\d+$/.test(delay)||!Number.isSafeInteger(value)||value<1||value>65535){this.error='Invalid template delay context.';return;}this.delayBlocks=value;}this.cd.markForCheck();});}

  loadDemoKeys(): void {
    this.hotKey = DEMO_HOT_KEY;
    this.coldKey = DEMO_COLD_KEY;
    this.templateHash = EXAMPLE_HASH;
    this.edited();
  }

  compileVault(): void {
    this.edited();
    try {
      if (this.targetBip !== 'bip-119')
        throw new Error(
          'Only the explicit CTV script template is implemented. Other proposals need their own complete construction.'
        );
      this.scripts = compileVaultScripts(
        this.hotKey,
        this.coldKey,
        this.delayBlocks,
        this.templateHash
      );
      this.compiled = true;
    } catch (error) {
      this.error =
        error instanceof Error ? error.message : 'Script construction failed';
    }
    this.cd.markForCheck();
  }
}
