/**
 * The onboarding wizard.
 *
 * Entry choices: open one public address without saving, create a
 * portfolio from one address, add a Bitcoin watch-only wallet (xpub /
 * descriptor), import an address list, or create a manual-only portfolio.
 * Private credentials are detected and rejected locally before any
 * network request, and the wizard never fakes progress or data.
 */

import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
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
            Encrypted in this browser. Never asks for seed phrases or private keys.
          </p>
          <ol class="stepper" aria-label="Progress">
            @for (label of stepLabels; track label; let i = $index) {
              <li [class.done]="i < stepIndex()" [class.current]="i === stepIndex()" [attr.aria-current]="i === stepIndex() ? 'step' : null">
                <span class="dot">{{ i + 1 }}</span><span class="label">{{ label }}</span>
              </li>
            }
          </ol>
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
            <button type="button" class="choice featured" [disabled]="preparingManual()" (click)="choose('address')">
              <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg></span>
              <strong i18n="@@universe.portfolio.onboarding.from-address">Create from one address</strong>
              <span i18n="@@universe.portfolio.onboarding.from-address-copy">Paste an address. See its balance and history.</span>
              <em class="badge" i18n="@@universe.portfolio.onboarding.recommended">Easiest</em>
            </button>
            <button type="button" class="choice" [disabled]="preparingManual()" (click)="choose('watch-only')">
              <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/></svg></span>
              <strong i18n="@@universe.portfolio.onboarding.watch-only">Add a Bitcoin watch-only wallet</strong>
              <span i18n="@@universe.portfolio.onboarding.watch-only-copy">Paste the public key from your wallet app. Finds every address.</span>
            </button>
            <button type="button" class="choice" [disabled]="preparingManual()" (click)="choose('list')">
              <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M4 6h2v2H4V6Zm4 0h12v2H8V6Zm-4 5h2v2H4v-2Zm4 0h12v2H8v-2Zm-4 5h2v2H4v-2Zm4 0h12v2H8v-2Z"/></svg></span>
              <strong i18n="@@universe.portfolio.onboarding.list">Import an address list</strong>
              <span i18n="@@universe.portfolio.onboarding.list-copy">Paste one address per line.</span>
            </button>
            <details class="more-ways">
              <summary i18n="@@universe.portfolio.onboarding.more-ways">More ways</summary>
              <div class="more-grid">
                <button type="button" class="choice" [disabled]="preparingManual()" (click)="choose('manual')">
                  <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 17.2V21h3.8l11-11-3.8-3.8-11 11ZM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8L20.7 7Z"/></svg></span>
                  <strong i18n="@@universe.portfolio.onboarding.manual">Create a manual-only portfolio</strong>
                  <span i18n="@@universe.portfolio.onboarding.manual-copy">Type in amounts yourself.</span>
                </button>
                <button type="button" class="choice" [disabled]="preparingManual()" (click)="choose('ephemeral')">
                  <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg></span>
                  <strong i18n="@@universe.portfolio.onboarding.ephemeral">Open one address without saving</strong>
                  <span i18n="@@universe.portfolio.onboarding.ephemeral-copy">Nothing is saved.</span>
                </button>
                <button type="button" class="choice" [disabled]="preparingManual()" (click)="openRestore()">
                  <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M5 20h14v-2H5v2Zm7-16-5 5h3v6h4V9h3l-5-5Z"/></svg></span>
                  <strong i18n="@@universe.portfolio.onboarding.restore">Restore a backup</strong>
                  <span i18n="@@universe.portfolio.onboarding.restore-copy">Open a .universe-portfolio file.</span>
                </button>
              </div>
            </details>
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
      .choices button.choice {
        display: grid; grid-template-columns: 40px 1fr auto; grid-template-rows: auto auto;
        column-gap: 14px; row-gap: 2px; align-items: center; padding: 14px 16px;
        transition: border-color .15s ease, transform .15s ease, box-shadow .15s ease;
      }
      .choices button.choice:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 18px rgba(0,0,0,.08); }
      .choices button.choice .ico {
        grid-row: 1 / span 2; width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;
        background: rgba(247,147,26,.14); color: #f7931a;
      }
      .choice strong { grid-column: 2; }
      .choice > span:not(.ico) { grid-column: 2; }
      .choice .badge {
        grid-column: 3; grid-row: 1 / span 2; font-style: normal; font-size: 11px; font-weight: 700;
        padding: 3px 10px; border-radius: 999px; background: var(--u-brand); color: var(--u-brand-contrast);
      }
      .choice.featured { border-color: var(--u-brand); }
      .more-ways > summary {
        cursor: pointer; color: var(--u-text-secondary); font-size: 14px; padding: 10px 4px; min-height: 44px;
        display: flex; align-items: center; gap: 8px; list-style: none;
      }
      .more-ways > summary::-webkit-details-marker { display: none; }
      .more-ways > summary::after {
        content: ''; width: 7px; height: 7px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor;
        transform: rotate(45deg) translateY(-2px); transition: transform .15s ease;
      }
      .more-ways[open] > summary::after { transform: rotate(-135deg) translateY(-2px); }
      .more-ways > summary:hover { color: var(--u-text-primary); }
      .more-grid { display: flex; flex-direction: column; gap: 10px; }
      .stepper { list-style: none; display: flex; gap: 6px; padding: 0; margin: 14px 0 0; flex-wrap: wrap; }
      .stepper li { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--u-text-muted); }
      .stepper li + li::before { content: ''; width: 18px; height: 1px; background: var(--u-border-strong); margin-right: 2px; }
      .stepper .dot {
        width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700;
        border: 1px solid var(--u-border-strong); color: var(--u-text-secondary);
      }
      .stepper li.current { color: var(--u-text-primary); font-weight: 600; }
      .stepper li.current .dot { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
      .stepper li.done .dot { background: var(--u-state-proven-surface, rgba(28,124,49,.12)); border-color: transparent; color: var(--u-state-proven, #1c7c31); }
      @media (prefers-reduced-motion: reduce) { .choices button.choice { transition: none; transform: none !important; } }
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
      h1 { margin: 0 0 4px; font-size: 26px; letter-spacing: -0.01em; color: var(--u-text-primary); }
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
  readonly stepLabels = [
    $localize`:@@universe.portfolio.onboarding.step-choose:Choose`,
    $localize`:@@universe.portfolio.onboarding.step-protect:Protect`,
    $localize`:@@universe.portfolio.onboarding.step-add:Add`,
  ];
  readonly stepIndex = computed(() => {
    switch (this.step()) {
      case 'choose': return 0;
      case 'vault': case 'unlock': return 1;
      default: return 2;
    }
  });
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
    if (this.route?.snapshot.queryParamMap.get('mode') === 'ephemeral') {this.choose('ephemeral');return;}
    // "Save to my portfolio" hands the address over in navigation state, so
    // it never appears in the URL and the person does not paste it twice.
    const handed = typeof history !== 'undefined' ? (history.state as { address?: unknown } | null)?.address : undefined;
    if (typeof handed === 'string' && addressContext(handed.trim()) !== null) {this.choose('address', handed.trim());}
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
