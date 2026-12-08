/**
 * The onboarding wizard.
 *
 * Entry choices: open one public address without saving, create a
 * portfolio from one address, add a Bitcoin watch-only wallet (xpub /
 * descriptor), import an address list, or create a manual-only portfolio.
 * Private credentials are detected and rejected locally before any
 * network request, and the wizard never fakes progress or data.
 */

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Address, NETWORK } from '@scure/btc-signer';
import { sha256 } from '@scure/btc-signer/utils';
import { createBase58check } from '@scure/base';
import { PortfoliosStore } from '../stores/portfolios.store';
import {
  looksSecretLike,
  secretRejectionCopy,
  looksLikePublicExtendedKey,
  looksLikeDescriptor,
} from '../shared/secret-detection';
import {
  classifyDescriptor,
  classifyExtendedKey,
} from '../shared/derivation';
import type { LocalAccount, LocalPortfolio, ScriptKind } from '../stores/portfolio-model';
import { importCsv, importJson, type ImportEntry } from '../workspace/workspace-import';

type EntryChoice =
  | 'ephemeral'
  | 'address'
  | 'watch-only'
  | 'list'
  | 'manual';

const addressBase58Check = createBase58check(sha256);

/** Validate checksums, payload sizes and supported mainnet versions locally. */
function addressContext(address: string): { chain: string; network: string } | null {
  if (address.length > 90) return null;
  try { Address(NETWORK).decode(address); return { chain: 'bitcoin', network: 'mainnet' }; } catch { /* Try other public formats. */ }
  try {
    const payload = addressBase58Check.decode(address);
    if (payload.length === 21 && [0x1e, 0x16].includes(payload[0])) return { chain: 'dogecoin', network: 'mainnet' };
    if (payload.length === 22 && payload[0] === 0x1c && [0xb8, 0xbd].includes(payload[1])) return { chain: 'zcash', network: 'mainnet' };
  } catch { /* Invalid checksum or encoding. */ }
  return null;
}

@Component({
  selector: 'app-onboarding',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <header>
        @if (stepChoice() === 'ephemeral') {
          <h1 i18n="@@universe.portfolio.onboarding.lookup-title">Look up one public address</h1>
          <p class="soft" i18n="@@universe.portfolio.onboarding.lookup-copy">Open its public evidence without creating a vault or saving a portfolio.</p>
        } @else {
          <h1 i18n="@@universe.portfolio.onboarding.title">Create your portfolio</h1>
          <p class="soft" i18n="@@universe.portfolio.onboarding.copy">
            Everything private stays in this browser, encrypted. Watch-only: seed phrases and
            private keys are never accepted.
          </p>
        }
      </header>

      @switch (step()) {
        @case ('choose') {
          <section class="choices" aria-label="Entry choices">
            @if (hasUniverseExtension()) {
              <button type="button" [disabled]="preparingManual() || importingExtension()" (click)="importFromUniverseWallet()">
                <strong>Import from Universe Wallet Extension (Read-only)</strong>
                <span>Reads public addresses only. Explorer never requests signing or private keys.</span>
              </button>
            }
            <button type="button" [disabled]="preparingManual()" (click)="choose('address')">
              <strong i18n="@@universe.portfolio.onboarding.from-address">Create from one address</strong>
              <span i18n="@@universe.portfolio.onboarding.from-address-copy">Track one public address with labels and history.</span>
            </button>
            <button type="button" [disabled]="preparingManual()" (click)="choose('watch-only')">
              <strong i18n="@@universe.portfolio.onboarding.watch-only">Add a Bitcoin watch-only wallet</strong>
              <span i18n="@@universe.portfolio.onboarding.watch-only-copy">Derive addresses from an xpub, ypub, zpub, or descriptor. The key never leaves this browser.</span>
            </button>
            <button type="button" [disabled]="preparingManual()" (click)="choose('list')">
              <strong i18n="@@universe.portfolio.onboarding.list">Import an address list</strong>
              <span i18n="@@universe.portfolio.onboarding.list-copy">Paste one public address per line.</span>
            </button>
            <button type="button" [disabled]="preparingManual()" (click)="choose('manual')">
              <strong i18n="@@universe.portfolio.onboarding.manual">Create a manual-only portfolio</strong>
              <span i18n="@@universe.portfolio.onboarding.manual-copy">Keep explicit, user-entered positions. Clearly separated from chain facts.</span>
            </button>
            <button type="button" [disabled]="preparingManual()" (click)="choose('ephemeral')">
              <strong i18n="@@universe.portfolio.onboarding.ephemeral">Open one address without saving</strong>
              <span i18n="@@universe.portfolio.onboarding.ephemeral-copy">No vault, no record, no history.</span>
            </button>
            <button type="button" [disabled]="preparingManual()" (click)="openRestore()">
              <strong i18n="@@universe.portfolio.onboarding.restore">Restore encrypted backup (.universe-portfolio)</strong>
              <span i18n="@@universe.portfolio.onboarding.restore-copy">Import an existing encrypted portfolio backup file in Portfolio Settings.</span>
            </button>
          </section>
          @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
          @if (preparingManual()) { <p class="soft" role="status" i18n="@@universe.portfolio.onboarding.manual-preparing">Preparing your manual portfolio…</p> }
        }
        @case ('vault') {
          <section class="panel">
            <h2 i18n="@@universe.portfolio.onboarding.vault-title">Protect your portfolio</h2>
            <p class="soft" i18n="@@universe.portfolio.onboarding.vault-copy">
              Choose a passphrase. It derives the encryption key in this browser and is never stored
              or sent. Losing it means losing local access to these definitions - the blockchain is untouched.
            </p>
            <label for="vault-passphrase">
              <span i18n="@@universe.portfolio.onboarding.passphrase">Passphrase</span>
              <input id="vault-passphrase" #passInput type="password" autocomplete="new-password" placeholder="At least 8 characters" required minlength="8" />
            </label>
            <label for="vault-passphrase-repeat">
              <span i18n="@@universe.portfolio.onboarding.passphrase-repeat">Repeat passphrase</span>
              <input id="vault-passphrase-repeat" #repeatInput type="password" autocomplete="new-password" placeholder="Repeat passphrase" required />
            </label>
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            <div class="actions">
              <button type="button" class="primary" [disabled]="creatingVault()" (click)="createVault(passInput.value, repeatInput.value)">
                @if (creatingVault()) { <span i18n="@@universe.portfolio.onboarding.vault-creating">Creating encrypted vault…</span> }
                @else { <span i18n="@@universe.portfolio.onboarding.vault-create">Create encrypted vault</span> }
              </button>
              <button type="button" [disabled]="creatingVault()" (click)="step.set('choose')" i18n="@@universe.portfolio.onboarding.back">Back</button>
            </div>
          </section>
        }
        @case ('unlock') {
          <section class="panel">
            <h2 i18n="@@universe.portfolio.onboarding.unlock-title">Unlock your portfolio vault</h2>
            <p class="soft" i18n="@@universe.portfolio.onboarding.unlock-existing-copy">Unlock the existing vault to save your portfolio.</p>
            <label>
              <span i18n="@@universe.portfolio.home.passphrase">Passphrase</span>
              <input #unlockInput type="password" autocomplete="current-password" required />
            </label>
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            <div class="actions">
              <button type="button" class="primary" [disabled]="unlockingVault()" (click)="unlockVault(unlockInput.value)">
                @if (unlockingVault()) { <span i18n="@@universe.portfolio.onboarding.unlocking">Unlocking…</span> }
                @else { <span i18n="@@universe.portfolio.home.unlock">Unlock</span> }
              </button>
              <button type="button" [disabled]="unlockingVault()" (click)="step.set('choose')" i18n="@@universe.portfolio.onboarding.back">Back</button>
            </div>
          </section>
        }
        @case ('input') {
          <section class="panel">
            <h2>{{ inputTitle() }}</h2>
            @if (error(); as message) { <p class="error" role="alert">{{ message }}</p> }
            @if (saving()) { <p role="status">{{ stepChoice() === 'ephemeral' ? 'Opening the public address…' : 'Saving the local portfolio…' }}</p> }
            @if (stepChoice() === 'ephemeral') {
              <label for="ephemeral-context" i18n="@@universe.portfolio.onboarding.lookup-network">Chain and network</label>
              <select [disabled]="saving()" id="ephemeral-context" #contextInput [value]="ephemeralContext()" (change)="selectEphemeralContext(contextInput.value)">
                <option value="bitcoin:mainnet">Bitcoin mainnet</option>
                <option value="dogecoin:mainnet">Dogecoin mainnet</option>
                <option value="zcash:mainnet">Zcash mainnet (transparent)</option>
              </select>
            }
            @if (stepChoice() === 'watch-only') {
              <label for="watch-network">Bitcoin network</label>
              <select id="watch-network" #watchNetworkInput [disabled]="saving()" [value]="watchNetwork()" (change)="selectWatchNetwork(watchNetworkInput.value)">
                <option value="mainnet">Mainnet</option><option value="testnet">Testnet</option>
                <option value="signet">Signet</option><option value="testnet4">Testnet4</option>
              </select>
              <p class="soft">Select the exact source network. Test-family public key encoding does not distinguish Testnet, Signet and Testnet4.</p>
            }
            <label for="onboarding-material">
              <span>{{ inputLabel() }}</span>
              @if (stepChoice() === 'watch-only') {
                <textarea id="onboarding-material" [disabled]="saving()" #materialInput rows="3" placeholder="xpub..., ypub..., zpub..., or output descriptor" (input)="validateMaterial(materialInput.value, materialInput)"></textarea>
              } @else {
                <textarea id="onboarding-material" #materialInput rows="4" [value]="prefilledMaterial()" placeholder="bc1q..., 1..., 3..., D..., or t1..." (input)="validateMaterial(materialInput.value, materialInput)"></textarea>
              }
            </label>
            @if (rejection(); as message) { <p class="error" role="alert">{{ message }}</p> }
            @if (validation(); as validation) { <p class="ok">{{ validation }}</p> }
            <p class="soft" i18n="@@universe.portfolio.onboarding.input-note">
              Detection runs locally before anything is sent or stored. Rejected input is discarded immediately.
            </p>
            <div class="actions">
              <button type="button" class="primary" [disabled]="!valid() || saving()" (click)="save()">
                @if (stepChoice() === 'ephemeral') { <span i18n="@@universe.portfolio.onboarding.open-unsaved">Open without saving</span> }
                @else { <span i18n="@@universe.portfolio.onboarding.save">Save portfolio</span> }
              </button>
              <button type="button" [disabled]="saving()" (click)="step.set('choose')" i18n="@@universe.portfolio.onboarding.back">Back</button>
            </div>
          </section>
        }
        @case ('done') {
          <section class="panel" role="status">
            <h2 i18n="@@universe.portfolio.onboarding.created">Portfolio created</h2>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
              <button type="button" [disabled]="saving() || preparingManual()" (click)="openSaved()">Open portfolio</button>
            } @else {
              <p class="soft" i18n="@@universe.portfolio.onboarding.created-copy">Opening the overview…</p>
            }
          </section>
        }
      }
    </div>
  `,
  styles: [
    `
      .wrap { max-width: 560px; margin: 0 auto; padding: 16px 8px; display: flex; flex-direction: column; gap: 16px; }
      .choices { display: flex; flex-direction: column; gap: 10px; }
      .choices button, .choices a.choice-link, .panel {
        text-align: left; padding: 16px; border-radius: 12px;
        border: 1px solid var(--u-border);
        background: var(--u-surface-raised);
        color: var(--u-text-primary);
        text-decoration: none;
        cursor: pointer; display: flex; flex-direction: column; gap: 4px; min-height: 44px;
      }
      .choices button:hover, .choices a.choice-link:hover { border-color: var(--u-brand); }
      .choices button strong, .choices a.choice-link strong { font-size: 14.5px; color: var(--u-text-primary); }
      .choices button span, .choices a.choice-link span { font-size: 12.5px; color: var(--u-text-muted); }
      .panel { cursor: default; }
      h1 { margin: 0; font-size: 20px; color: var(--u-text-primary); }
      h2 { margin: 0 0 8px; font-size: 16px; color: var(--u-text-primary); }
      label { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; font-size: 13px; color: var(--u-text-primary); }
      input, textarea, select {
        padding: 10px; border-radius: 8px;
        border: 1px solid var(--u-border-strong);
        background: var(--u-surface-page);
        color: var(--u-text-primary);
        font: inherit;
      }
      textarea { font-family: monospace; font-size: 12.5px; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
      button.primary, button { border-radius: 9px; border: 1px solid var(--u-border-strong); background: var(--u-surface-raised); color: var(--u-text-primary); padding: 10px 16px; min-height: 44px; cursor: pointer; }
      button.primary { background: var(--u-brand); color: var(--u-brand-contrast); border: none; font-weight: 600; }
      button:disabled { opacity: 0.5; cursor: not-allowed; }
      .error { color: var(--u-danger, #d93025); font-size: 13px; }
      .ok { color: var(--u-success, #1c7c31); font-size: 13px; }
      .soft { font-size: 12.5px; color: var(--u-text-muted); }
    `,
  ],
})
export class OnboardingComponent implements OnInit {
  readonly store = inject(PortfoliosStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly step = signal<'choose' | 'vault' | 'unlock' | 'input' | 'done'>('choose');
  readonly stepChoice = signal<EntryChoice>('address');
  readonly error = signal('');
  readonly creatingVault = signal(false);
  readonly saving = signal(false);
  readonly unlockingVault = signal(false);

  protected hasUniverseExtension(): boolean {
    if (typeof window === 'undefined') return false;
    const provider = (window as any).universe ?? (window as any).bitcoinUniverse;
    return Boolean(provider && (provider.isBitcoinUniverse || typeof provider.requestAccounts === 'function' || typeof provider.getAccounts === 'function'));
  }

  protected async importFromUniverseWallet(): Promise<void> {
    if (this.importingExtension() || typeof window === 'undefined') return;
    const provider = (window as any).universe ?? (window as any).bitcoinUniverse;
    if (!provider) {
      this.error.set('Universe Wallet extension is not available in this browser tab.');
      return;
    }
    this.error.set('');
    this.importingExtension.set(true);
    try {
      const candidates: string[] = [];
      const readList = (value: unknown): void => {
        if (typeof value === 'string' && value.trim()) {
          candidates.push(value.trim());
        } else if (Array.isArray(value)) {
          for (const item of value) {
            if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
            else if (item && typeof item === 'object' && typeof (item as any).address === 'string') candidates.push((item as any).address.trim());
          }
        } else if (value && typeof value === 'object' && typeof (value as any).address === 'string') {
          candidates.push((value as any).address.trim());
        }
      };

      if (typeof provider.requestAccounts === 'function') {
        readList(await provider.requestAccounts());
      } else if (typeof provider.getAccounts === 'function') {
        readList(await provider.getAccounts());
      }
      if (typeof provider.getDogecoinAccount === 'function') {
        try { readList(await provider.getDogecoinAccount()); } catch { /* Optional chain scope may be unavailable. */ }
      }
      if (typeof provider.getZcashAccount === 'function') {
        try { readList(await provider.getZcashAccount()); } catch { /* Optional chain scope may be unavailable. */ }
      }

      const uniqueValid = Array.from(new Set(candidates)).filter((addr) => addressContext(addr) !== null);
      if (!uniqueValid.length) {
        this.error.set('Universe Wallet did not return a recognized public Bitcoin, Dogecoin, or Zcash address. Unlock the extension or paste your public address below.');
        return;
      }
      const joined = uniqueValid.join('\n');
      this.choose('list', joined);
    } catch (err: any) {
      const msg = err && typeof err === 'object' && typeof err.message === 'string' && err.message.trim()
        ? err.message.trim()
        : 'Unable to read public accounts from Universe Wallet extension.';
      this.error.set(`Universe Wallet read-only import did not complete: ${msg}`);
    } finally {
      this.importingExtension.set(false);
    }
  }

  protected openRestore(): void {
    void this.router.navigate(['/portfolio/settings']);
  }
  readonly preparingManual = signal(false);
  readonly importingExtension = signal(false);
  readonly prefilledMaterial = signal('');
  readonly rejection = signal('');
  readonly validation = signal('');
  readonly valid = signal(false);
  readonly ephemeralContext = signal('bitcoin:mainnet');
  readonly watchNetwork = signal<'mainnet' | 'testnet' | 'signet' | 'testnet4'>('mainnet');

  private portfolio: LocalPortfolio | null = null;
  private importedEntries: ImportEntry[] = [];
  private material = '';

  ngOnInit(): void {
    if (this.route?.snapshot.queryParamMap.get('mode') === 'ephemeral') {this.choose('ephemeral');}
  }

  protected choose(choice: EntryChoice, initialMaterial = ''): void {
    if (this.preparingManual() || this.saving()) {return;}
    this.error.set('');
    this.stepChoice.set(choice);
    this.prefilledMaterial.set(initialMaterial);
    this.validateMaterial(initialMaterial);
    if (choice === 'ephemeral') {
      this.step.set('input');
      return;
    }
    void this.prepareEntry();
  }

  protected inputTitle(): string {
    switch (this.stepChoice()) {
      case 'ephemeral':
      case 'address':
        return $localize`:@@universe.portfolio.onboarding.address-title:Add one public address`;
      case 'watch-only':
        return $localize`:@@universe.portfolio.onboarding.watch-title:Add a watch-only wallet`;
      default:
        return $localize`:@@universe.portfolio.onboarding.list-title:Import an address list`;
    }
  }

  protected inputLabel(): string {
    switch (this.stepChoice()) {
      case 'ephemeral':
        return $localize`:@@universe.portfolio.onboarding.single-address-label:Public address`;
      case 'watch-only':
        return $localize`:@@universe.portfolio.onboarding.watch-label:Extended public key or output descriptor`;
      default:
        return $localize`:@@universe.portfolio.onboarding.address-label:Public address(es)`;
    }
  }

  protected async createVault(passphrase: string, repeat: string): Promise<void> {
    if (this.creatingVault()) return;
    if (passphrase.length < 8) {
      this.error.set($localize`:@@universe.portfolio.onboarding.passphrase-short:Use at least 8 characters.`);
      return;
    }
    if (passphrase !== repeat) {
      this.error.set($localize`:@@universe.portfolio.onboarding.passphrase-mismatch:The passphrases do not match.`);
      return;
    }
    this.error.set('');
    this.creatingVault.set(true);
    try {
      await this.store.createVault(passphrase);
      if (this.stepChoice() === 'manual') {await this.finishManual();}
      else {this.step.set('input');}
    } catch {
      this.error.set('The encrypted vault could not be created. Check browser storage availability and retry.');
    } finally {
      this.creatingVault.set(false);
    }
  }

  /**
   * Local validation before anything leaves the page. Private material
   * trips the safety check and the input model is cleared immediately.
   */
  protected validateMaterial(value: string, input?: HTMLTextAreaElement): void {
    this.material = value;
    this.rejection.set('');
    this.validation.set('');
    this.valid.set(false);
    this.importedEntries = [];
    const text = value.trim();
    if (text.length === 0) return;
    const secret = looksSecretLike(text);
    if (secret.secret && secret.kind !== null) {
      this.rejection.set(secretRejectionCopy(secret.kind));
      this.material = '';
      if (input) {input.value = '';}
      return;
    }
    if (this.stepChoice() === 'ephemeral') {
      const [chain, network] = this.ephemeralContext().split(':');
      const context = addressContext(text);
      const recognized = context?.chain === chain && context.network === network;
      if (!recognized) {
        this.rejection.set($localize`:@@universe.portfolio.onboarding.single-address-bad:Enter one public address on the selected chain and network. Lists and private credentials are not accepted.`);
        return;
      }
      this.validation.set($localize`:@@universe.portfolio.onboarding.single-address-ok:Public address recognized. Nothing will be saved.`);
      this.valid.set(true);
      return;
    }
    if (this.stepChoice() === 'watch-only') {
      const extended = looksLikePublicExtendedKey(text)
        ? classifyExtendedKey(text)
        : null;
      if (extended !== null) {
        if (extended.testnet !== (this.watchNetwork() !== 'mainnet')) { this.rejection.set('Public key encoding does not match the selected Bitcoin network family.'); return; }
        this.validation.set(
          $localize`:@@universe.portfolio.onboarding.xpub-ok:Extended public key accepted (${extended.script}:SCRIPT:).`,
        );
        this.valid.set(true);
        return;
      }
      const descriptor = looksLikeDescriptor(text) ? classifyDescriptor(text) : null;
      if (descriptor !== null) {
        if (descriptor.testnet !== (this.watchNetwork() !== 'mainnet')) { this.rejection.set('Descriptor key encoding does not match the selected Bitcoin network family.'); return; }
        this.validation.set(
          descriptor.checksumValid === false
            ? $localize`:@@universe.portfolio.onboarding.descriptor-bad-checksum:The descriptor parses but its checksum is not valid - check for typos.`
            : $localize`:@@universe.portfolio.onboarding.descriptor-ok:Descriptor accepted.`,
        );
        this.valid.set(descriptor.checksumValid !== false);
        return;
      }
      this.rejection.set(
        $localize`:@@universe.portfolio.onboarding.watch-bad:That is not a recognized extended public key or public descriptor.`,
      );
      return;
    }
    const imported = this.parseList(text);
    const addresses = imported.entries.map((entry) => entry.address);
    const unknown = imported.entries.filter((entry) => {
      const context = addressContext(entry.address);
      return !context || (entry.chain && entry.chain !== context.chain) || (entry.network && entry.network !== context.network);
    });
    if (addresses.length === 0 || unknown.length > 0 || imported.rejected > 0) {
      this.rejection.set(
        $localize`:@@universe.portfolio.onboarding.addresses-bad:Some entries are not recognized public addresses on a supported chain.`,
      );
      return;
    }
    this.importedEntries = imported.entries;
    this.validation.set(
      $localize`:@@universe.portfolio.onboarding.addresses-ok:${addresses.length}:count: address(es) recognized.`,
    );
    this.valid.set(true);
  }

  protected async unlockVault(passphrase: string): Promise<void> {
    if (this.unlockingVault()) {return;}
    this.error.set('');
    this.unlockingVault.set(true);
    try {
      if (await this.store.unlock(passphrase)) {
        if (this.stepChoice() === 'manual') {await this.finishManual();}
        else {this.step.set('input');}
      } else {
        this.error.set($localize`:@@universe.portfolio.home.unlock-failed:That passphrase did not unlock the portfolio.`);
      }
    } catch {
      this.error.set($localize`:@@universe.portfolio.onboarding.unlock-error:The encrypted vault could not be unlocked. Check browser storage availability and retry.`);
    } finally {
      this.unlockingVault.set(false);
    }
  }

  protected selectWatchNetwork(network: string): void {
    if (this.saving() || !['mainnet', 'testnet', 'signet', 'testnet4'].includes(network)) return;
    this.watchNetwork.set(network as 'mainnet' | 'testnet' | 'signet' | 'testnet4'); this.validateMaterial(this.material);
  }

  protected selectEphemeralContext(context: string): void {
    this.ephemeralContext.set(context);
    this.validateMaterial(this.material);
  }

  /**
   * Parses a pasted list through the workspace importers, so an address
   * list with labels, groups, CSV headers, or JSON shape carries its
   * labels into the new portfolio. Plain whitespace lists still work.
   */
  private parseList(text: string): { entries: ImportEntry[]; rejected: number } {
    if (/^[[{]/.test(text)) {
      const asJson = importJson(text);
      if (asJson.entries.length > 0 || asJson.rejections.length > 0) {
        return { entries: asJson.entries, rejected: asJson.rejections.length };
      }
    }
    const rows = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const looksTabular =
      rows.length > 0 &&
      rows.every((line) => line.split(',').length >= 2 || !line.includes(','));
    if (looksTabular && rows.some((line) => line.includes(','))) {
      const asCsv = importCsv(text);
      if (asCsv.entries.length > 0) {
        return { entries: asCsv.entries, rejected: asCsv.rejections.length };
      }
    }
    return {
      entries: rows.map((line) => {
        const address = line.split(/[\s,;]+/)[0] ?? line;
        return { chain: '', network: '', address, label: '', group: '' };
      }),
      rejected: 0,
    };
  }

  protected async save(): Promise<void> {
    if (this.saving() || this.step() === 'done') return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.validateMaterial(this.material);
      if (!this.valid()) return;
      const choice = this.stepChoice(), material = this.material, ephemeralContext = this.ephemeralContext(), watchNetwork = this.watchNetwork();
      if (choice === 'ephemeral') {
        this.validateMaterial(this.material);
        if (!this.valid()) {return;}
        const [chain, network] = ephemeralContext.split(':');
        if (!await this.router.navigate(['/portfolio', chain, network, material.trim()])) throw Error('Navigation unavailable');
        return;
      }
      const portfolio =
        this.portfolio ??
        (await this.store.createPortfolio(this.defaultName()));
      this.portfolio = portfolio;
      const now = new Date().toISOString();
      const accounts: LocalAccount[] = [...portfolio.accounts];
      if (choice === 'watch-only') {
        const extended = classifyExtendedKey(material);
        const descriptor = extended === null ? classifyDescriptor(material) : null;
        if (extended !== null) {
          accounts.push({
            id: crypto.randomUUID(),
            name: $localize`:@@universe.portfolio.onboarding.watch-account:Watch-only wallet`,
            chain: 'bitcoin',
            network: watchNetwork,
            kind: 'xpub',
            xpub: { key: extended.key, script: extended.script as ScriptKind, account: 0, gapLimit: 20, branches: ['external'] },
            tags: [],
            createdAt: now,
          });
        } else if (descriptor !== null) {
          accounts.push({
            id: crypto.randomUUID(),
            name: $localize`:@@universe.portfolio.onboarding.descriptor-account:Descriptor wallet`,
            chain: 'bitcoin',
            network: watchNetwork,
            kind: 'descriptor',
            descriptor: { value: descriptor.value, gapLimit: 20 },
            tags: [],
            createdAt: now,
          });
        }
      } else {
        const imported = this.parseList(material);
        for (const entry of imported.entries) {
          const match = addressContext(entry.address);
          if (match === null) continue;
          accounts.push({
            id: crypto.randomUUID(),
            name: entry.label.length > 0 ? entry.label : entry.address.slice(0, 12) + '…',
            chain: entry.chain.length > 0 ? entry.chain : match.chain,
            network: entry.network.length > 0 ? entry.network : match.network,
            kind: imported.entries.length > 1 ? 'addresses' : 'address',
            addresses: [entry.address],
            tags: [],
            createdAt: now,
          });
        }
      }
      await this.store.updatePortfolio(portfolio.id, (current) => ({ ...current, accounts }));
      this.step.set('done');
      await this.openPrepared();
    } catch {
      this.error.set(this.stepChoice() === 'ephemeral'
        ? 'The public address could not be opened. No portfolio was saved. Retry opening the address.'
        : 'The local portfolio could not be saved. Check that the vault is unlocked and browser storage is available, then retry. Any prepared definition will be reused.');
    } finally { this.saving.set(false); }
  }

  protected async openSaved(): Promise<void> {
    if (this.saving() || this.preparingManual() || this.step() !== 'done' || !this.portfolio) return;
    this.saving.set(true);
    try { await this.openPrepared(); } finally { this.saving.set(false); }
  }

  private async openPrepared(): Promise<void> {
    this.error.set('');
    try {
      if (!this.portfolio || !await this.router.navigate(['/portfolio/p', this.portfolio.id, 'overview'])) throw Error('Navigation unavailable');
    } catch {
      this.error.set('The portfolio was saved, but its overview could not be opened. Retry opening it; the saved accounts will not be written again.');
    }
  }

  private async prepareEntry(): Promise<void> {
    this.preparingManual.set(true);
    try {
      // A direct /portfolio/new navigation has not visited the home probe.
      const kind = this.store.vaultKind() === 'absent' ? await this.store.initialize() : this.store.vaultKind();
      if (kind === 'unlocked') {
        if (this.stepChoice() === 'manual') {await this.finishManual();}
        else {this.step.set('input');}
      }
      else {this.step.set(kind === 'locked' ? 'unlock' : 'vault');}
    } catch {
      this.error.set($localize`:@@universe.portfolio.onboarding.vault-probe-error:The encrypted vault could not be opened. Check browser storage availability and retry.`);
    } finally {
      this.preparingManual.set(false);
    }
  }

  private async finishManual(): Promise<void> {
    if (this.store.vaultKind() !== 'unlocked') {
      this.step.set(this.store.vaultKind() === 'locked' ? 'unlock' : 'vault');
      return;
    }
    try {
      const portfolio = this.portfolio ?? await this.store.createPortfolio($localize`:@@universe.portfolio.onboarding.manual-name:Manual portfolio`);
      this.portfolio = portfolio;
      this.step.set('done');
      await this.openPrepared();
    } catch {
      this.error.set($localize`:@@universe.portfolio.onboarding.manual-save-error:The manual portfolio could not be saved. Check browser storage availability and retry.`);
      this.step.set('choose');
    }
  }

  private defaultName(): string {
    switch (this.stepChoice()) {
      case 'watch-only':
        return $localize`:@@universe.portfolio.onboarding.default-watch:Watch-only portfolio`;
      case 'list':
        return $localize`:@@universe.portfolio.onboarding.default-list:Address list portfolio`;
      default:
        return $localize`:@@universe.portfolio.onboarding.default-address:My portfolio`;
    }
  }
}
