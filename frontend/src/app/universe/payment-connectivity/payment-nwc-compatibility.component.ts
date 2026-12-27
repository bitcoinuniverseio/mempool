import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

@Component({
  selector: 'app-payment-nwc-compatibility',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="What an app can ask" i18n-heading="@@mempool.connect.c-title"></app-connect-head>
      <section class="panel">
        <h2 i18n="@@mempool.connect.c-can">It can spend</h2>
        <ul class="tiles"><li class="spend"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" /></svg><span i18n="@@mempool.connect.c-bill">Pay a bill</span></li></ul>
        <h2 i18n="@@mempool.connect.c-cannot">It cannot spend</h2>
        <ul class="tiles"><li *ngFor="let ask of looks"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="ask.icon" /></svg>{{ ask.name }}</li></ul>
        <p><b i18n="@@mempool.connect.c-decides">Your wallet decides.</b>&ngsp;<span i18n="@@mempool.connect.c-limit">Set a limit there before you connect.</span></p>
        <a class="btn btn-primary" [routerLink]="'/payments/nwc/inspect' | relativeUrl" i18n="@@mempool.connect.check-connection">Check a connection</a>
      </section>
    </div>
  `,
  styles: [CONNECT_STYLES, `.spend { border: 2px solid var(--u-brand); }`],
})
export class PaymentNwcCompatibilityComponent {
  readonly looks = [
    { name: $localize`:@@mempool.connect.c-make:Make a bill`, icon: 'M6 3h9l4 4v14H6zM15 3v4h4M12.500 10v7M9 13.500h7' },
    { name: $localize`:@@mempool.connect.c-paid:Bill paid?`, icon: 'M6 3h9l4 4v14H6zM15 3v4h4M9 14l2.500 2.500L16 12' },
    { name: $localize`:@@mempool.connect.c-balance:Your balance`, icon: 'M4 7h15v12H4zM4 7l11-3v3M15 13h4' },
    { name: $localize`:@@mempool.connect.c-your-limit:Your limit`, icon: 'M4 16a8 8 0 1 1 16 0M12 16l4-5' },
    { name: $localize`:@@mempool.connect.c-payments:Your payments`, icon: 'M8 6h12M8 12h12M8 18h12M4 6h.010M4 12h.010M4 18h.010' },
  ];
}
