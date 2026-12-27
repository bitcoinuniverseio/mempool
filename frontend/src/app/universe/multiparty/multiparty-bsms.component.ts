import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';

@Component({
  selector: 'app-multiparty-bsms',
  standalone: true,
  imports: [CommonModule, SharedWalletHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Set up a shared wallet" i18n-heading="@@mempool.ms-setup.set-up-a-shared-wallet"></app-shared-wallet-head>
      <ol class="grid">
        <li class="panel">
          <svg viewBox="0 0 200 110" aria-hidden="true"><rect x="16" y="14" width="36" height="58" rx="7" /><rect x="82" y="38" width="36" height="58" rx="7" /><rect x="148" y="14" width="36" height="58" rx="7" /><path class="hot" d="M60 44q14 0 16 12m64-12q-14 0-16 12M71 52l5 5 5-6m48 1-5 5-5-6" /><circle class="hot" cx="34" cy="36" r="5" /><circle class="hot" cx="166" cy="36" r="5" /><path class="hot" d="M34 41v14m0-5h5M166 41v14m0-5h5" /></svg>
          <h2 i18n="@@mempool.ms-setup.share">Share</h2><p i18n="@@mempool.ms-setup.each-device-gives-its-public-key">Each device gives its public key.</p>
        </li>
        <li class="panel">
          <svg viewBox="0 0 200 110" aria-hidden="true"><rect x="30" y="16" width="50" height="78" rx="8" /><rect x="120" y="16" width="50" height="78" rx="8" /><path class="hot" d="M42 44h26M42 54h26M42 64h16M132 44h26M132 54h26M132 64h16M94 50h12M94 60h12" /></svg>
          <h2 i18n="@@mempool.vaults.compare">Compare</h2><p i18n="@@mempool.ms-setup.all-devices-must-show-the-same-cod">All devices must show the same code.</p>
        </li>
        <li class="panel">
          <svg viewBox="0 0 200 110" aria-hidden="true"><rect x="72" y="12" width="56" height="86" rx="9" /><path class="hot" d="M86 56l10 10 19-22" /></svg>
          <h2 i18n="@@mempool.ms-setup.save">Save</h2><p i18n="@@mempool.ms-setup.your-device-then-warns-you-of-a-wr">Your device then warns you of a wrong address.</p>
        </li>
      </ol>
      <a class="maker" href="https://sparrowwallet.com/" target="_blank" rel="noopener noreferrer"><img src="/resources/universe/brands/sparrow.png" alt="" width="56" height="56"><span><b i18n="@@mempool.ms-setup.make-one-with-sparrow">Make one with Sparrow</b><ng-container i18n="@@mempool.ms-setup.opens-sparrowwallet-com">Opens sparrowwallet.com</ng-container></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></svg></a>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    ol { list-style: none; }
    .panel svg { fill: none; height: 130px; margin: 0 auto; max-width: 100%; stroke: var(--u-text-muted); stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .panel .hot { stroke: var(--u-brand); }
    .maker { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-brand); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 16px; margin: 16px auto 0; max-width: 480px; padding: 16px; text-decoration: none; }
    .maker:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .maker span { flex: 1; min-width: 0; }
    .maker b { display: block; font-size: 1.15rem; }
    .maker svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 24px; }
  `],
})
export class MultipartyBsmsComponent {}
