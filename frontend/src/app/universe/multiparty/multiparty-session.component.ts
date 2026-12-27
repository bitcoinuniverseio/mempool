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
      <h1>Signing session</h1>
      <section class="panel">
        <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19" /><path d="M18 19a6 6 0 1 1 9 5q-3 2-3 5M24 35v.500" /></svg>
        <div role="alert"><h2>We cannot tell if this session exists.</h2></div>
        <p>Not verified</p>
        <a class="btn btn-primary" [routerLink]="'/tools/multiparty/musig2' | relativeUrl">Check a signature yourself</a>
        <details *ngIf="sessionId"><summary>Session ID</summary><p>{{ sessionId }}</p></details>
      </section>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); margin: 0 auto 20px; max-width: 720px; }
    .panel { align-items: center; margin: 0 auto; max-width: 720px; }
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
