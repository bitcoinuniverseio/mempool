import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as QRCode from 'qrcode';
import { CONNECT_STYLES, ConnectHeadComponent } from './connect-look';

/** An address such as you@wallet.com, or null. Small letters, digits, dots, dashes, plus signs and underscores, as wallets agreed. */
export function lightningAddress(typed: string): { name: string; host: string } | null {
  const match = /^([a-z0-9._+-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})$/.exec(typed.trim().toLowerCase().replace(/^lightning:/, ''));
  return match && { name: match[1], host: match[2] };
}

@Component({
  selector: 'app-payment-lightning-address',
  standalone: true,
  imports: [CommonModule, FormsModule, ConnectHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-connect-head heading="Get paid with your address" i18n-heading="@@mempool.connect.l-title"></app-connect-head>
      <section class="panel">
        <div class="code" [class.empty]="!address"><canvas #code [hidden]="!address" role="img" [attr.aria-label]="address ? words.qr + ' ' + whole : null"></canvas><img *ngIf="!address" src="/resources/universe/brands/lightning.png" alt="" width="96" height="96"></div>
        <h2 *ngIf="address" aria-live="polite">{{ whole }}</h2>
        <div class="field">
          <label for="lightning-address" i18n="@@mempool.connect.l-yours">Your Lightning address</label>
          <input id="lightning-address" name="address" class="form-control" type="text" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="you@wallet.com" [ngModel]="typed" (ngModelChange)="type($event)" [attr.aria-invalid]="typed.trim().length > 3 && !address ? true : null">
        </div>
        <div class="go" *ngIf="address"><button type="button" class="btn btn-primary" (click)="save()" i18n="@@mempool.connect.l-save">Save picture</button><button type="button" class="btn btn-outline-primary" (click)="copy()">{{ copied ? words.copied : words.copy }}</button></div>
        <p *ngIf="address" i18n="@@mempool.connect.l-note">Anyone can scan it with a Lightning wallet. We did not check that the address exists.</p>
      </section>
    </div>
  `,
  styles: [CONNECT_STYLES, `
    .code { align-items: center; background: #fff; border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; height: 272px; justify-content: center; max-width: 100%; padding: 16px; width: 272px; }
    .code.empty { background: var(--u-surface-inset); border-style: dashed; border-width: 2px; }
    .code img { border-radius: 24px; }
    h2 { overflow-wrap: anywhere; }
    .field { display: grid; gap: 12px; text-align: left; width: 100%; }
    .go { display: flex; flex-wrap: wrap; gap: 12px; width: 100%; }
    .go .btn { flex: 1 1 10rem; }
  `],
})
export class PaymentLightningAddressComponent {
  /** Words the template chooses between. */
  readonly words = {
    qr: $localize`:@@mempool.connect.qr:QR code to pay`,
    copy: $localize`:@@mempool.connect.copy-address:Copy address`,
    copied: $localize`:@@mempool.common.copied:Copied`,
  };
  @ViewChild('code') code?: ElementRef<HTMLCanvasElement>;
  typed = '';
  copied = false;
  address: { name: string; host: string } | null = null;
  constructor(private cdr: ChangeDetectorRef) {}
  get whole(): string { return this.address ? this.address.name + '@' + this.address.host : ''; }

  type(value: string): void {
    this.typed = value; this.copied = false; this.address = lightningAddress(value);
    if (!this.address) { return; }
    if (this.code) { QRCode.toCanvas(this.code.nativeElement, 'lightning:' + this.whole, { width: 240, margin: 0, errorCorrectionLevel: 'M' }, () => this.cdr.markForCheck()); }
  }
  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.whole); this.copied = true; } catch { this.copied = false; }
    this.cdr.markForCheck();
  }
  save(): void {
    const from = this.code?.nativeElement;
    if (!from) { return; }
    // A white edge, so the code still scans on a dark page or a poster.
    const canvas = document.createElement('canvas'), edge = 32, context = canvas.getContext('2d');
    canvas.width = canvas.height = from.width + edge * 2;
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(from, edge, edge);
    const link = document.createElement('a'); link.href = canvas.toDataURL('image/png'); link.download = this.whole + '.png'; link.click();
  }
}
