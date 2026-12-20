import { Component, Input } from '@angular/core';
import { AddressMatch, AddressTypeInfo } from '@app/shared/address-utils';

@Component({
  selector: 'app-address-text',
  templateUrl: './address-text.component.html',
  styleUrls: ['./address-text.component.scss'],
  standalone: false,
})
export class AddressTextComponent {
  @Input() address: string;
  @Input() info: AddressTypeInfo | null;
  @Input() similarity: { score: number, match: AddressMatch, group: number } | null;

  /** A fixed head and tail, so stacked addresses line up on a narrow screen. */
  short(address: string | null | undefined): string {
    const text = address || '';
    return text.length > 15 ? `${text.slice(0, 6)}…${text.slice(-6)}` : text;
  }

  min = Math.min;

  groupColors: string[] = [
    'var(--primary)',
    'var(--success)',
    'var(--info)',
    'white',
  ];
}
