import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { MIX_STYLES } from './mix-look';

@Component({
  selector: 'app-collaborative-privacy-wabisabi',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl mix">
      <h1>WabiSabi</h1>
      <p class="lead-in">Put in any amount. Get common sizes back.</p>
      <figure>
        <svg viewBox="0 0 320 176" role="img" aria-label="Your 0.07 and a stranger's 0.08 go in. Three coins of 0.05 come out. Nobody else can tell which are yours.">
          <path *ngFor="let y of [48, 128]" class="way" [attr.d]="'M100 ' + y + 'C136 ' + y + ' 130 88 160 88'" />
          <path *ngFor="let y of [28, 88, 148]" class="way" [attr.d]="'M160 88C190 88 184 ' + y + ' 220 ' + y" />
          <g class="you"><rect x="2" y="26" width="98" height="44" rx="10" /><text x="51" y="54">You 0.07</text></g>
          <g><rect x="2" y="106" width="98" height="44" rx="10" /><text x="51" y="134">0.08</text></g>
          <g *ngFor="let y of [6, 66, 126]"><rect x="220" [attr.y]="y" width="98" height="44" rx="10" /><text x="269" [attr.y]="y + 28">? 0.05</text></g>
          <circle cx="160" cy="88" r="20" /><path class="swap" d="M151 83h18l-5-5M169 93h-18l5 5" />
        </svg>
        <figcaption>Same size, so they look alike</figcaption>
      </figure>
      <section class="know" aria-labelledby="wabisabi-know"><img src="/resources/universe/brands/wasabi.png" alt="" width="56" height="56"><div><h2 id="wabisabi-know">You choose who runs the mix</h2><p>Wasabi's own service closed in June 2024. Whoever runs it may find out which coins are yours.</p></div></section>
      <nav aria-label="Next">
        <a class="main" href="https://wasabiwallet.io" target="_blank" rel="noopener noreferrer">Open Wasabi Wallet<span class="visually-hidden"> (opens in a new tab)</span></a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [MIX_STYLES],
})
export class CollaborativePrivacyWabisabiComponent {
}
