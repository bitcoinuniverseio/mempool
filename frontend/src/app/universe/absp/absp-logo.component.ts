import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AbspToken, isDbtc } from './absp';

/** A token's own logo. Only DBTC has a verified one; a shared symbol never borrows it. */
@Component({
  selector: 'app-absp-logo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (dbtc) { <img class="ab-logo" src="/resources/universe/protocols/dbtc.png" alt="" width="72" height="72"> }
    @else { <span class="ab-letter" aria-hidden="true">{{ (token.symbol || token.name).charAt(0) }}</span> }`,
  styleUrls: ['./absp.scss'],
})
export class AbspLogoComponent {
  @Input({ required: true }) token: AbspToken;
  get dbtc(): boolean { return isDbtc(this.token.address); }
}
