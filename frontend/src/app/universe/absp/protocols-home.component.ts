import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The protocol wall, with a short way in to the tokens that live on another chain. */
@Component({
  selector: 'app-protocols-home',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-protocol-directory><nav class="ab-home" aria-label="Tokens on BNB Smart Chain" i18n-aria-label="@@mempool.absp.home">
      <a class="ab-button" routerLink="/protocols/absp/dbtc"><img src="/resources/universe/protocols/dbtc.png" alt="" width="32" height="32">DBTC</a>
      <a class="ab-button" routerLink="/protocols/absp"><img src="/resources/universe/protocols/absp.png" alt="" width="32" height="32"><ng-container i18n="@@mempool.absp.all">All ABSP tokens</ng-container></a>
    </nav></app-protocol-directory>`,
  styleUrls: ['./absp.scss'],
  styles: [`.ab-home { display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin-bottom: var(--u-space-4); } .ab-home a { padding-left: 0.4rem; } img { border-radius: 50%; }`],
})
export class ProtocolsHomeComponent {}
