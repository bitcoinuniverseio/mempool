import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';

/** One address that turns into a new one for each payment. */
@Component({
  selector: 'app-silent-picture', standalone: true, imports: [CommonModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure>
      <svg viewBox="0 0 312 130" role="img" aria-label="One address turns into a new one for each payment" i18n-aria-label="@@mempool.silent.picture">
        <path class="way" d="M78 65C130 65 130 23 176 23M78 65h98M78 65c52 0 52 42 98 42" />
        <rect class="tag" x="6" y="43" width="72" height="44" rx="10" /><path class="lock" d="M34 63v-5a8 8 0 0 1 16 0v5M31 63h22v14H31z" />
        <image *ngFor="let row of rows" href="/resources/universe/chains/bitcoin.svg" x="180" [attr.y]="row.y - 21" width="32" height="32" />
        <text *ngFor="let row of rows" x="220" [attr.y]="row.y">{{ row.text }}</text>
      </svg>
      <figcaption i18n="@@mempool.silent.caption">Each payment gets its own new address. Only the owner can link them.</figcaption>
    </figure>
  `,
  styles: [`
    figure { margin: 1.25rem 0 0; }
    svg { display: block; margin: 0 auto; max-width: 460px; width: 100%; }
    .way { fill: none; stroke: var(--u-text-secondary); stroke-dasharray: 3 5; stroke-width: 2; }
    .tag { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 2; }
    .lock { fill: none; stroke: var(--u-brand); stroke-linejoin: round; stroke-width: 2.5; }
    text { fill: var(--u-text-primary); font-size: 13px; font-weight: 600; }
    figcaption { margin-top: 0.75rem; text-align: center; }
  `],
})
export class SilentPictureComponent {
  readonly rows = [{ y: 28, text: $localize`:@@mempool.silent.pay-1:Payment 1` }, { y: 70, text: $localize`:@@mempool.silent.pay-2:Payment 2` }, { y: 112, text: $localize`:@@mempool.silent.pay-3:Payment 3` }];
}
