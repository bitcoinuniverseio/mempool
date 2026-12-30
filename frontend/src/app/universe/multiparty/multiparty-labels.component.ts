import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';

@Component({
  selector: 'app-multiparty-labels',
  standalone: true,
  imports: [CommonModule, SharedWalletHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Name your payments" i18n-heading="@@mempool.ms-labels.name-your-payments"></app-shared-wallet-head>
      <section class="panel">
        <span class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        <div class="move">
          <ul><li *ngFor="let label of labels"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="label.icon" /></svg><b>{{ label.name }}</b><span>{{ label.amount }}</span></li></ul>
          <div class="file"><svg viewBox="0 0 120 64" aria-hidden="true"><path d="M4 32h24M92 32h24M108 24l8 8-8 8" /><path class="page" d="M42 6h24l12 12v40H42zM66 6v12h12M50 32h20M50 42h20" /></svg><b i18n="@@mempool.ms-labels.one-small-file">One small file</b></div>
          <ul><li *ngFor="let label of labels"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="label.icon" /></svg><b>{{ label.name }}</b><span>{{ label.amount }}</span></li></ul>
        </div>
        <p i18n="@@mempool.ms-labels.change-wallet-keep-the-names">Change wallet, keep the names.</p>
      </section>
      <a class="maker" href="https://sparrowwallet.com/" target="_blank" rel="noopener noreferrer"><img src="/resources/universe/brands/sparrow.png" alt="" width="56" height="56"><span><b i18n="@@mempool.ms-labels.works-in-sparrow">Works in Sparrow</b><ng-container i18n="@@mempool.ms-labels.file-then-export-wallet">File, then Export Wallet</ng-container></span></a>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    .u-sample-badge { align-self: center; }
    .move { align-items: center; display: grid; gap: 16px; }
    ul { border: 2px solid var(--u-border-strong); border-radius: 22px; display: grid; gap: 4px; list-style: none; margin: 0 auto; max-width: 320px; padding: 16px 12px; width: 100%; }
    li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; gap: 10px; grid-template-columns: 28px 1fr auto; min-height: 48px; padding: 6px 12px; text-align: left; }
    li svg { color: var(--u-brand); height: 26px; width: 26px; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; }
    .file { align-items: center; display: flex; flex-direction: column; gap: 4px; }
    .file svg { color: var(--u-text-muted); height: 72px; stroke-width: 3; width: 136px; }
    .page { stroke: var(--u-brand); }
    .maker { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 16px; margin: 16px auto 0; max-width: 480px; padding: 16px; text-decoration: none; }
    .maker:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .maker b { display: block; font-size: 1.15rem; }
    @media (max-width: 767px) { .file svg { transform: rotate(90deg); margin: 24px 0; } .file svg .page { transform: rotate(-90deg); transform-box: fill-box; transform-origin: center; } }
    @media (min-width: 768px) { .move { grid-template-columns: 1fr auto 1fr; } }
  `],
})
export class MultipartyLabelsComponent {
  readonly labels = [
    { name: $localize`:@@mempool.ms-labels.salary:Salary`, amount: '+0.021', icon: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16' },
    { name: $localize`:@@mempool.ms-labels.rent:Rent`, amount: '-0.012', icon: 'M4 11 12 4l8 7v9H4zM10 20v-6h4v6' },
    { name: $localize`:@@mempool.ms-labels.coffee:Coffee`, amount: '-0.00004', icon: 'M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 11h2a2 2 0 0 1 0 5h-2M9 3v3M13 3v3' },
  ];
}
