import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { SHARED_WALLET_STYLES } from './shared-wallet-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-multiparty-session',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1 class="mid" i18n="@@mempool.ms-session.signing-session">Signing session</h1>
      <section class="panel">
        <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19" /><path d="M18 19a6 6 0 1 1 9 5q-3 2-3 5M24 35v.500" /></svg>
        <div role="alert"><h2 i18n="@@mempool.ms-session.we-cannot-tell-if-this-session-exi">We cannot tell if this session exists.</h2></div>
        <p i18n="@@mempool.ms-session.not-verified">Not verified</p>
        <a class="btn btn-primary" [routerLink]="'/tools/multiparty/musig2' | relativeUrl" i18n="@@mempool.ms-session.check-a-signature-yourself">Check a signature yourself</a>
        <details *ngIf="sessionId"><summary i18n="@@mempool.ms-session.session-id">Session ID</summary><p>{{ sessionId }}</p></details>
      </section>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); margin: 0 auto 20px; max-width: clamp(720px, 63.0857vw, 972px); }
    .panel { align-items: center; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); }
    svg { color: var(--u-text-muted); fill: none; height: 88px; stroke: currentColor; stroke-linecap: round; stroke-width: 3; width: 88px; }
    details p { overflow-wrap: anywhere; }
  `],
})
export class MultipartySessionComponent implements OnInit {
  sessionId = '';

  private readonly route = inject(ActivatedRoute);

  ngOnInit(): void {
    this.sessionId = this.route.snapshot.paramMap.get('sessionId') || '';
  }
}
