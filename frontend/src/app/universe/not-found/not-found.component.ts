import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SeoService } from '@app/services/seo.service';

/** An address nothing answers to. Says so, and offers the places most people want. */
@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterModule],
  template: `
    <section class="lost">
      <img src="/resources/universe/chains/bitcoin.svg" alt="" width="96" height="96">
      <h1 i18n="universe.not-found.title">Nothing here</h1>
      <p i18n="universe.not-found.lede">This page does not exist. Search above, or pick a place to start.</p>
      <nav aria-label="Popular pages" i18n-aria-label="universe.not-found.nav">
        <a class="main" routerLink="/" i18n="universe.not-found.home">Home</a>
        <a routerLink="/collections" i18n="universe.not-found.collections">Collections</a>
        <a routerLink="/tokens" i18n="universe.not-found.tokens">Tokens</a>
        <a routerLink="/blocks" i18n="universe.not-found.blocks">Blocks</a>
      </nav>
    </section>
  `,
  styles: [`
    .lost { align-items: center; display: flex; flex-direction: column; justify-content: center; min-height: 60vh; padding: 2rem 1rem; text-align: center; }
    img { border-radius: 50%; height: 96px; margin-bottom: 1.75rem; width: 96px; }
    h1 { font-size: clamp(2rem, 1.4rem + 2.4vw, 3rem); font-weight: 800; letter-spacing: -0.03em; margin: 0 0 0.5rem; }
    p { color: var(--u-text-secondary); margin: 0 0 1.75rem; }
    nav { display: flex; flex-wrap: wrap; gap: 10px 24px; justify-content: center; }
    a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 700; min-height: 44px; text-decoration: none; }
    a:hover { text-decoration: underline; }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .main { background: var(--u-brand); border-radius: var(--u-radius-md); padding: 0 18px; color: var(--u-brand-contrast); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent implements OnInit {
  constructor(private readonly seo: SeoService) {}

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@universe.not-found.seo:Page not found`);
    this.seo.logSoft404();
  }
}
