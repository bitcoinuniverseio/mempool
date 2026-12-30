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
      <app-node-safe-head heading="Can strangers get in?" i18n-heading="@@mempool.node-safe.q-strangers"></app-node-safe-head>
      <ul class="cards keep">
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 10h34v22H7z M18 40h12 M24 32v8" /><path d="M17 21l5 5 9-10" /></svg><h2 i18n="@@mempool.node-safe.only-this">Orders from this computer only</h2><span i18n="@@mempool.node-safe.only-this-2">That is how Bitcoin Core starts. Keep it so.</span></li>
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="16" cy="24" r="8" /><path d="M24 24h18v7 M35 24v5" /></svg><h2 i18n="@@mempool.node-safe.no-password">Set no password yourself</h2><span i18n="@@mempool.node-safe.no-password-2">Bitcoin Core makes a new secret key each time it starts.</span></li>
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 28h32v12H8z M15 34h1 M22 34h1 M14 28V12 M34 28V12" /></svg><h2 i18n="@@mempool.node-safe.port">Close port 8332 in your router</h2><span i18n="@@mempool.node-safe.port-2">Port 8333 may be open. Other nodes use it.</span></li>
      </ul>
      <section class="panel">
        <h2 i18n="@@mempool.node-safe.settings">Settings to copy</h2>
        <pre tabindex="0" aria-label="Settings to copy" i18n-aria-label="@@mempool.node-safe.settings">{{ example }}</pre>
        <button type="button" class="btn btn-primary" (click)="copy()">{{ copied ? say.copied + ' ✓' : say.copy }}</button>
        <p class="quiet" aria-live="polite">{{ failed ? say.failed : say.about }}</p>
        <a class="btn btn-outline-primary" href="https://github.com/bitcoin/bitcoin/blob/v29.0/doc/JSON-RPC-interface.md#security" target="_blank" rel="noopener noreferrer"><span i18n="@@mempool.node-safe.guide">Bitcoin Core safety guide</span><span class="visually-hidden" i18n="@@mempool.node-safe.tab"> (opens a new tab)</span></a>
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
  /** Words the template chooses between. */
  readonly say = {
    failed: $localize`:@@mempool.node-safe.copy-failed:Copying did not work. Select the text above.`,
    about: $localize`:@@mempool.node-safe.about-conf:For bitcoin.conf. This page does not check your setup.`,
    copy: $localize`:@@mempool.common.copy:Copy`,
    copied: $localize`:@@mempool.common.copied:Copied`,
  };
  example = LOCAL_RPC_EXAMPLE;
  copied = false;
  failed = false;
  private readonly cdr = inject(ChangeDetectorRef);
  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.example); this.copied = true; this.failed = false; } catch { this.copied = false; this.failed = true; }
    this.cdr.markForCheck();
  }
}
