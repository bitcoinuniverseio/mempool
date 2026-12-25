import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { NODE_SAFE_STYLES, NodeSafeHeadComponent } from './node-security-look';
export const LOCAL_RPC_EXAMPLE =
  '# Only this computer may give orders\nserver=1\n# No rpcpassword or rpcauth here: Bitcoin Core makes its own secret key\nrest=0';
@Component({
  selector: 'app-node-security-configuration',
  standalone: true,
  imports: [NodeSafeHeadComponent],
  template: `
    <div class="container-xl py-4">
      <app-node-safe-head heading="Can strangers get in?"></app-node-safe-head>
      <ul class="cards keep">
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 10h34v22H7z M18 40h12 M24 32v8" /><path d="M17 21l5 5 9-10" /></svg><h2>Orders from this computer only</h2><span>That is how Bitcoin Core starts. Keep it so.</span></li>
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="16" cy="24" r="8" /><path d="M24 24h18v7 M35 24v5" /></svg><h2>Set no password yourself</h2><span>Bitcoin Core makes a new secret key each time it starts.</span></li>
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 28h32v12H8z M15 34h1 M22 34h1 M14 28V12 M34 28V12" /></svg><h2>Close port 8332 in your router</h2><span>Port 8333 may be open. Other nodes use it.</span></li>
      </ul>
      <section class="panel">
        <h2>Settings to copy</h2>
        <pre tabindex="0" aria-label="Settings to copy">{{ example }}</pre>
        <button type="button" class="btn btn-primary" (click)="copy()">{{ copied ? 'Copied ✓' : 'Copy' }}</button>
        <p class="quiet" aria-live="polite">{{ failed ? 'Copying did not work. Select the text above.' : 'For bitcoin.conf. This page does not check your setup.' }}</p>
        <a class="btn btn-outline-primary" href="https://github.com/bitcoin/bitcoin/blob/v29.0/doc/JSON-RPC-interface.md#security" target="_blank" rel="noopener noreferrer">Bitcoin Core safety guide<span class="visually-hidden"> (opens a new tab)</span></a>
      </section>
    </div>
  `,
  styles: [NODE_SAFE_STYLES, `
    .keep h2 { font-size: 1.15rem; }
    .keep svg { background: var(--u-brand-subtle); border-radius: var(--u-radius-md); color: var(--u-brand); fill: none; height: 72px; padding: 12px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 72px; }
    pre { background: var(--u-surface-inset); border-radius: var(--u-radius-md); color: var(--u-text-primary); font-size: 0.95rem; margin: 0; overflow-wrap: anywhere; padding: 16px; text-align: left; white-space: pre-wrap; width: 100%; }
  `],
})
export class NodeSecurityConfigurationComponent {
  example = LOCAL_RPC_EXAMPLE;
  copied = false;
  failed = false;
  private readonly cdr = inject(ChangeDetectorRef);
  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.example); this.copied = true; this.failed = false; } catch { this.copied = false; this.failed = true; }
    this.cdr.markForCheck();
  }
}
