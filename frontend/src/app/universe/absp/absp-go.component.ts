import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AbspToken, INSCRIBE_HOME, marketOf } from './absp';

/** The two ways onward, in the same place on every ABSP page. */
@Component({
  selector: 'app-absp-go',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<nav class="ab-go" aria-label="Go to" i18n-aria-label="@@mempool.absp.go">
    <a class="ab-button main" [href]="market" i18n="@@mempool.absp.market">Go to market</a>
    <a class="ab-button" [href]="inscribe" i18n="@@mempool.absp.inscribe">Create on Inscribe</a>
  </nav>`,
  styleUrls: ['./absp.scss'],
})
export class AbspGoComponent {
  @Input() token: AbspToken | null = null;
  readonly inscribe = INSCRIBE_HOME;
  get market(): string { return marketOf(this.token); }
}
