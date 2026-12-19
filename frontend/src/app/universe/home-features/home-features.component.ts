import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

interface Logo { src: string; tile?: 'dark' | 'light'; label: string }

const CHAINS: readonly Logo[] = [
  { src: '/resources/universe/chains/bitcoin.svg', label: 'Bitcoin' },
  { src: '/resources/universe/chains/dogecoin.png', label: 'Dogecoin' },
  { src: '/resources/universe/chains/zcash.png', label: 'Zcash' },
];

/* The pools that find most blocks, by their own marks. */
const POOLS: readonly Logo[] = [
  { src: '/resources/mining-pools/foundryusa.svg', label: 'Foundry USA' },
  { src: '/resources/mining-pools/antpool.svg', label: 'AntPool' },
  { src: '/resources/mining-pools/f2pool.svg', label: 'F2Pool' },
  { src: '/resources/mining-pools/viabtc.svg', label: 'ViaBTC' },
];

const PROTOCOLS: readonly Logo[] = [
  { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark', label: 'Ordinals' },
  { src: '/resources/universe/protocols/runes.png', tile: 'dark', label: 'Runes' },
  { src: '/resources/universe/protocols/brc20.png', tile: 'light', label: 'BRC-20' },
  { src: '/resources/universe/protocols/rare-sats.svg', label: 'Rare sats' },
  { src: '/resources/universe/protocols/op-inscriptions.svg', label: 'OP inscriptions' },
  { src: '/resources/universe/protocols/stamps.jpg', label: 'Stamps' },
];

/**
 * Three things to do next, each shown as a picture instead of a paragraph:
 * a wallet across chains, the token and art families, and an AI connected
 * to live data.
 */
@Component({
  selector: 'app-home-features',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="features" aria-labelledby="features-title">
      <h2 id="features-title">Do more with your coins</h2>
      <div class="grid">
        <a class="feature" routerLink="/mining">
          <div class="stage stage-wallet" aria-hidden="true">
            <div class="orbit pools">
              <img *ngFor="let p of pools" [src]="p.src" alt="" width="52" height="52" loading="lazy">
            </div>
            <div class="bars"><span></span><span></span><span></span><span></span><span></span></div>
          </div>
          <div class="copy">
            <strong>Who mines blocks</strong>
            <span>Pools, rewards and difficulty, live.</span>
          </div>
          <span class="go">See mining <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>

        <a class="feature" routerLink="/protocols">
          <div class="stage stage-assets" aria-hidden="true">
            <img *ngFor="let p of protocols; let i = index" [src]="p.src" alt="" width="48" height="48" loading="lazy"
                 [ngClass]="p.tile ? 'u-logo-tile-' + p.tile : ''">
          </div>
          <div class="copy">
            <strong>See tokens and art</strong>
            <span>Ordinals, Runes, BRC-20 and more.</span>
          </div>
          <span class="go">Browse assets <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>

        <a class="feature" routerLink="/agents">
          <div class="stage stage-agent" aria-hidden="true">
            <span class="bubble ai">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/></svg>
            </span>
            <span class="wire"></span>
            <span class="bubble ux"><svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><rect x="7.5" y="7.5" width="31" height="31" rx="3.5" fill="none" stroke="currentColor" stroke-width="5" opacity="0.45"/><rect x="25.5" y="25.5" width="31" height="31" rx="3.5" fill="currentColor"/></svg></span>
            <span class="wire back"></span>
            <span class="stack"><img *ngFor="let c of chains" [src]="c.src" alt="" width="26" height="26"></span>
          </div>
          <div class="copy">
            <strong>Connect your AI</strong>
            <span>Live chain data for Claude or Cursor.</span>
          </div>
          <span class="go">Connect <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        </a>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .features { margin: var(--u-space-2) 0 var(--u-space-5); }
    h2 { font-size: clamp(1.35rem, 1.1rem + 1vw, 1.75rem); font-weight: 800; letter-spacing: -0.02em; margin: 0 0 var(--u-space-3); }
    .grid { display: grid; gap: var(--u-space-3); grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .feature { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 20px; color: var(--u-text-primary); display: flex; flex-direction: column; overflow: hidden; text-decoration: none; transition: transform .2s var(--u-ease-out), box-shadow .2s ease, border-color .2s ease; }
    .feature:hover, .feature:focus-visible { border-color: var(--u-brand-border); box-shadow: var(--u-shadow-md); color: var(--u-text-primary); text-decoration: none; transform: translateY(-3px); }
    .feature:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
    .stage { align-items: center; background: var(--u-surface-sunken); display: flex; height: 150px; justify-content: center; position: relative; }
    .copy { display: grid; gap: 4px; padding: var(--u-space-3) var(--u-space-3) 0; }
    .copy strong { font-size: var(--u-text-lg); font-weight: 700; }
    .copy span { color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    .go { align-items: center; color: var(--u-brand); display: inline-flex; font-size: var(--u-text-sm); font-weight: 700; gap: 6px; padding: var(--u-space-2) var(--u-space-3) var(--u-space-3); }
    .go svg { transition: transform .2s var(--u-ease-out); }
    .feature:hover .go svg { transform: translateX(3px); }

    .orbit { display: flex; }
    .orbit img { border: 3px solid var(--u-surface-sunken); border-radius: 50%; box-shadow: var(--u-shadow-sm); margin-left: -14px; transition: transform .25s var(--u-ease-out); }
    .orbit img:first-child { margin-left: 0; }
    .orbit.pools img { background: var(--u-surface-raised); object-fit: contain; padding: 9px; }
    .feature:hover .orbit img { transform: translateY(-4px); }
    .feature:hover .orbit img:nth-child(2) { transition-delay: 40ms; }
    .feature:hover .orbit img:nth-child(3) { transition-delay: 80ms; }
    .bars { align-items: flex-end; bottom: 18px; display: flex; gap: 5px; height: 28px; position: absolute; right: 22px; }
    .bars span { background: var(--u-brand); border-radius: 3px; opacity: .35; width: 7px; }
    .bars span:nth-child(1) { height: 30%; } .bars span:nth-child(2) { height: 55%; } .bars span:nth-child(3) { height: 45%; }
    .bars span:nth-child(4) { height: 80%; } .bars span:nth-child(5) { height: 100%; opacity: .8; }

    .stage-assets { display: grid; gap: 10px; grid-template-columns: repeat(3, 48px); place-content: center; }
    .stage-assets img { border-radius: 12px; box-shadow: var(--u-shadow-sm); object-fit: contain; transition: transform .25s var(--u-ease-out); }
    .feature:hover .stage-assets img { transform: scale(1.06); }
    .feature:hover .stage-assets img:nth-child(even) { transform: scale(1.06) rotate(-4deg); }

    .stage-agent { gap: 8px; padding: 0 var(--u-space-3); }
    .bubble { border-radius: 14px; display: grid; flex: none; height: 52px; place-items: center; width: 52px; }
    .bubble.ai { background: var(--u-brand-subtle); color: var(--u-brand); }
    .bubble.ux { background: var(--u-surface-raised); border: 1px solid var(--u-border); color: var(--u-brand); }
    .wire { background: var(--u-border-strong); border-radius: 2px; flex: 1; height: 2px; max-width: 48px; position: relative; }
    .wire::after { animation: wire 1.6s linear infinite; background: var(--u-brand); border-radius: 50%; content: ''; height: 6px; left: -6px; position: absolute; top: -2px; width: 6px; }
    .wire.back::after { animation-delay: .8s; }
    @keyframes wire { to { left: 100%; } }
    .stack { display: grid; gap: 4px; }
    .stack img { border-radius: 50%; }

    @media (max-width: 991.98px) { .grid { grid-template-columns: 1fr; } .feature { display: grid; grid-template-columns: 150px 1fr; grid-template-rows: 1fr auto; } .stage { grid-row: span 2; height: auto; min-height: 130px; } .copy { padding-top: var(--u-space-3); } }
    @media (max-width: 575.98px) {
      .feature { grid-template-columns: 1fr; grid-template-rows: auto; }
      .stage { grid-row: auto; height: 120px; min-height: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .feature, .orbit img, .stage-assets img, .go svg { transition: none; }
      .feature:hover { transform: none; }
      .wire::after { animation: none; }
    }
  `],
})
export class HomeFeaturesComponent {
  readonly chains = CHAINS;
  readonly protocols = PROTOCOLS;
  readonly pools = POOLS;
}
