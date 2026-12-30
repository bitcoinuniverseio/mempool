import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { MIX_STYLES } from './mix-look';

@Component({
  selector: 'app-collaborative-privacy-whirlpool',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl mix">
      <h1>Whirlpool</h1>
      <p class="lead-in" i18n="@@mempool.mix-whirl.five-equal-coins-in-five-equal-coi">Five equal coins in. Five equal coins out.</p>
      <figure>
        <svg viewBox="0 0 320 236" role="img" aria-label="Five equal coins go in, one of them yours. Five equal coins come out, and nobody can see which is yours." i18n-aria-label="@@mempool.mix-whirl.five-equal-coins-go-in-one-of-them">
          <ng-container *ngFor="let y of rows; let i = index">
            <path class="way" [attr.d]="'M92 ' + y + 'C136 ' + y + ' 130 118 160 118C190 118 184 ' + y + ' 228 ' + y" />
            <g [class.you]="i === 0"><rect x="2" [attr.y]="y - 18" width="90" height="36" rx="10" /><text x="47" [attr.y]="y + 6">{{ i === 0 ? say.you : '0.01' }}</text></g>
            <g><rect x="228" [attr.y]="y - 18" width="90" height="36" rx="10" /><text x="273" [attr.y]="y + 6">?</text></g>
          </ng-container>
          <circle cx="160" cy="118" r="20" /><path class="swap" d="M151 113h18l-5-5M169 123h-18l5 5" />
        </svg>
        <figcaption i18n="@@mempool.mix-whirl.mix-again-to-hide-better">Mix again to hide better</figcaption>
      </figure>
      <section class="know" aria-labelledby="whirlpool-know"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2" /></svg><div><h2 id="whirlpool-know" i18n="@@mempool.mix-whirl.the-first-whirlpool-is-closed">The first Whirlpool is closed</h2><p i18n="@@mempool.mix-whirl.it-shut-down-in-april-2024-we-have">It shut down in April 2024. We have not checked newer versions.</p></div></section>
      <nav aria-label="Next" i18n-aria-label="@@mempool.mix-wabi.next">
        <a class="main" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl" i18n="@@mempool.mix-whirl.see-payjoin-wallets">See Payjoin wallets</a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" i18n="@@mempool.mix-wabi.back-to-coinjoin">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [MIX_STYLES],
})
export class CollaborativePrivacyWhirlpoolComponent {
  /** Words the page switches between. */
  readonly say = {
    you: $localize`:@@mempool.pj-home.you:You`,
  };
  readonly rows = [22, 70, 118, 166, 214];
}
