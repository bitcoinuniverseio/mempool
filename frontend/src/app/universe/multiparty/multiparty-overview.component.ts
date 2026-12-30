import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { KeyRowComponent, KeyState, SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';

export interface SharedWallet { name: string; need: number; keys: number; }

/** What happens to a wallet that needs `need` of its `keys` keys once `gone` of them are lost or stolen. */
export function afterLosing(wallet: SharedWallet, gone: number): { open: boolean; keys: KeyState[] } {
  const left = wallet.keys - gone, open = left >= wallet.need;
  return { open, keys: Array.from({ length: wallet.keys }, (_, i): KeyState => i >= left ? 'lost' : open && i < wallet.need ? 'used' : 'spare') };
}
export function withStolen(wallet: SharedWallet, stolen: number): { open: boolean; keys: KeyState[] } {
  return { open: stolen >= wallet.need, keys: Array.from({ length: wallet.keys }, (_, i): KeyState => i < stolen ? 'stolen' : 'spare') };
}

@Component({
  selector: 'app-multiparty-overview',
  standalone: true,
  imports: [CommonModule, SharedWalletHeadComponent, KeyRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Shared wallets" i18n-heading="@@mempool.ms-home.shared-wallets"></app-shared-wallet-head>
      <div class="picks" role="group" aria-label="Kind of wallet" i18n-aria-label="@@mempool.ms-home.kind-of-wallet">
        <button *ngFor="let wallet of wallets" type="button" class="pick" [attr.aria-pressed]="wallet === chosen" (click)="chosen = wallet">{{ wallet.name }}<small i18n="@@mempool.ms-home.n-of-n-keys">{{ wallet.need }} of {{ wallet.keys }} keys</small></button>
      </div>
      <div class="grid" aria-live="polite">
        <section class="panel">
          <h2 i18n="@@mempool.ms-home.to-pay">To pay</h2>
          <app-key-row aria-hidden="true" [keys]="pay.keys" [open]="true"></app-key-row>
          <p class="good"><b i18n="@@mempool.ms-home.any-n-keys-open-it">Any {{ chosen.need }} keys open it</b></p>
        </section>
        <section class="panel">
          <h2 i18n="@@mempool.ms-home.you-lose-a-key">You lose a key</h2>
          <app-key-row aria-hidden="true" [keys]="lost.keys" [open]="lost.open"></app-key-row>
          <p [class.good]="lost.open" [class.bad]="!lost.open"><b>{{ lost.open ? say.youCanStillPay : say.yourMoneyIsStuck }}</b></p>
        </section>
        <section class="panel">
          <h2 i18n="@@mempool.ms-home.a-thief-takes-a-key">A thief takes a key</h2>
          <app-key-row aria-hidden="true" [keys]="stolen.keys" [open]="stolen.open"></app-key-row>
          <p class="good"><b i18n="@@mempool.ms-home.your-money-is-safe">Your money is safe</b></p>
        </section>
      </div>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES],
})
export class MultipartyOverviewComponent {
  /** Words the page switches between. */
  readonly say = {
    youCanStillPay: $localize`:@@mempool.ms-home.you-can-still-pay:You can still pay`,
    yourMoneyIsStuck: $localize`:@@mempool.ms-home.your-money-is-stuck:Your money is stuck`,
  };
  readonly wallets: readonly SharedWallet[] = [
    { name: $localize`:@@mempool.ms-home.just-me:Just me`, need: 2, keys: 3 }, { name: $localize`:@@mempool.ms-home.couple:Couple`, need: 2, keys: 2 }, { name: $localize`:@@mempool.ms-home.family:Family`, need: 2, keys: 4 }, { name: $localize`:@@mempool.ms-home.company:Company`, need: 3, keys: 5 },
  ];
  chosen = this.wallets[0];
  get pay(): { open: boolean; keys: KeyState[] } { return afterLosing(this.chosen, 0); }
  get lost(): { open: boolean; keys: KeyState[] } { return afterLosing(this.chosen, 1); }
  get stolen(): { open: boolean; keys: KeyState[] } { return withStolen(this.chosen, 1); }
}
