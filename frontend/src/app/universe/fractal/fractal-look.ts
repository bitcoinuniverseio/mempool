import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { formatAtomicAmount } from '../universe-evidence';

export const FRACTAL_STYLES = `
  .page { padding-block: 2rem 4rem; }
  .card-box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 0 auto 16px; max-width: clamp(760px, 66.5905vw, 1026px); padding: 24px 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); }
  .mid { align-items: center; display: flex; flex-direction: column; gap: 14px; text-align: center; }
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; text-align: center; }
  p { margin: 0; overflow-wrap: anywhere; }
  .quiet { color: var(--u-text-secondary); }
  .big { font-size: clamp(1.8rem, 8vw, 2.7rem); font-weight: 700; line-height: 1.1; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; }
  .btn, .btn:hover { text-decoration: none; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; width: 100%; }
  .go .btn { flex: 1 1 200px; max-width: 300px; }
  .tiles { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); list-style: none; margin: 16px 0 0; padding: 0; text-align: center; }
  .tiles li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); overflow-wrap: anywhere; padding: 14px 8px; }
  .tiles b { display: block; font-size: 1.15rem; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  dl { margin: 8px 0 0; text-align: left; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;

/** A token amount with its decimals in place. */
export function tokens(atomic: string | null, decimals: number): string {
  return atomic === null ? $localize`:@@mempool.common.unknown:Unknown` : formatAtomicAmount(atomic, decimals) || $localize`:@@mempool.common.unknown:Unknown`;
}
/** How far the minting is, in percent. Only when both numbers are really known. */
export function minted(supply: string, max: string | null): number | null {
  if (max === null || !/^\d+$/.test(max) || !/^\d+$/.test(supply) || BigInt(max) === 0n || BigInt(supply) > BigInt(max)) { return null; }
  return Number(BigInt(supply) * 1000n / BigInt(max)) / 10;
}
const STATES: Record<string, string> = { active: $localize`:@@mempool.fractal-word.being-used:Being used`, minting: $localize`:@@mempool.fractal-word.can-still-be-made:Can still be made`, capped: $localize`:@@mempool.fractal-word.all-made:All made` };
export const stateSays = (state: string | null): string => state === null ? $localize`:@@mempool.common.unknown:Unknown` : STATES[state] ?? $localize`:@@mempool.common.unknown:Unknown`;

/** The heading and tabs of the Fractal pages. */
@Component({
  selector: 'app-fractal-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Fractal pages" i18n-aria-label="@@mempool.fractal-tab.fractal-pages">
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/fractal' | relativeUrl" i18n="@@mempool.room.t-blocks">Blocks</a>
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLink]="'/fractal/cat20' | relativeUrl" i18n="@@mempool.show.tokens">Tokens</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class FractalHeadComponent { @Input() heading = ''; }

/** One Bitcoin block, and the twenty Fractal is built to make in the same time. */
@Component({
  selector: 'app-fractal-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="race" role="img" aria-label="In ten minutes: one Bitcoin block, twenty Fractal blocks" i18n-aria-label="@@mempool.fractal-tab.in-ten-minutes-one-bitcoin-block-t">
      <div><img src="/resources/universe/chains/bitcoin.svg" alt="" width="44" height="44"><span class="one"></span></div>
      <div><img src="/resources/universe/brands/fractal.svg" alt="" width="44" height="44"><span class="many"><i *ngFor="let b of blocks"></i></span></div>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    .race { display: grid; gap: 18px; margin: 0 auto; max-width: clamp(440px, 41.9048vw, 616px); }
    .race > div { align-items: center; display: flex; gap: 14px; }
    img { background: var(--u-logo-plate); border-radius: 50%; flex: none; }
    .one, .many { flex: 1; height: 44px; min-width: 0; }
    .one { background: #f7931a; border-radius: 8px; }
    .many { display: grid; gap: 4px; grid-template-columns: repeat(10, 1fr); }
    i { background: var(--u-brand); border-radius: 4px; }
  `],
})
export class FractalPictureComponent { readonly blocks = Array.from({ length: 20 }); }
