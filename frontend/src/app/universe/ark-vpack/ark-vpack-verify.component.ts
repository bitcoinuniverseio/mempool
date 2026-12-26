import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ARK_STYLES, ArkHeadComponent, sats } from './ark-look';

@Component({
  selector: 'app-ark-vpack-verify',
  standalone: true,
  imports: [FormsModule, RelativeUrlPipe, CommonModule, RouterModule, ArkHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ark-head heading="Is my coin still there?" i18n-heading="@@mempool.ark.still"></app-ark-head>
      <section class="panel">
        <div class="field"><label for="ark-anchor" i18n="@@mempool.ark.coin-id">Coin ID from your Ark wallet</label><input id="ark-anchor" type="text" class="form-control" placeholder="Code, colon, number" i18n-placeholder="@@mempool.ark.shape" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="outpoint" (ngModelChange)="invalidate()"></div>
        <button type="button" class="btn btn-primary wide" [disabled]="loading || !outpoint.trim()" (click)="verify()">{{ loading ? say.busy : say.check }}</button>
        <details><summary i18n="@@mempool.ark.compare">Compare with an address rule</summary><div class="field"><label for="ark-descriptor" i18n="@@mempool.ark.rule">Rule from your wallet</label><textarea id="ark-descriptor" class="form-control" rows="3" autocomplete="off" spellcheck="false" placeholder="tr(...) or wsh(...)" [(ngModel)]="descriptor" (ngModelChange)="invalidate()"></textarea></div></details>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      </section>
      <div aria-live="polite">
        <section *ngIf="result as r" class="panel">
          <span class="mark" [class.good]="r.spend_status === 'unspent'" [class.bad]="r.spend_status === 'spent' || r.spend_status === 'invalid-output'" aria-hidden="true">{{ r.spend_status === 'unspent' ? '✓' : r.spend_status === 'unknown' ? '?' : '×' }}</span>
          <h2>{{ says[r.spend_status] }}</h2>
          <p *ngIf="r.amount_sats !== null && r.amount_sats !== undefined" class="big">{{ sats(r.amount_sats) }}</p>
          <p *ngIf="r.spend_status === 'unspent' && r.exists_onchain === false" i18n="@@mempool.ark.no-block">It is not in a block yet.</p>
          <p *ngIf="r.commitment_matches !== null" [class.good]="r.commitment_matches" [class.bad]="!r.commitment_matches">{{ r.commitment_matches ? say.fits : say.fitsNot }}</p>
          <p class="note">{{ note[r.spend_status] }}</p>
          <a *ngIf="r.exists_onchain !== null" class="btn btn-outline-primary" [routerLink]="['/tx' | relativeUrl, r.anchor_outpoint.split(':')[0]]" i18n="@@mempool.ark.see-payment">See the payment</a>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.ark.on-top">Blocks on top</dt><dd>{{ r.confirmations ?? say.unknown }}</dd><dt>Script</dt><dd>{{ r.script_pub_key ?? say.unknown }}</dd><dt i18n="@@mempool.ark.at-block">Seen at block</dt><dd>{{ r.source.block_hash }}</dd><dt i18n="@@mempool.ark.at">Seen at</dt><dd>{{ r.source.observed_at | date:'medium' }}</dd><dt i18n="@@mempool.ark.checked">What was checked</dt><dd>{{ r.verification_scope }}</dd><ng-container *ngFor="let issue of r.errors"><dt i18n="@@mempool.ark.note">Note</dt><dd>{{ issue }}</dd></ng-container></dl></details>
        </section>
      </div>
    </div>
  `,
  styles: [ARK_STYLES, `
    .mark { align-items: center; background: var(--u-surface-inset); border: 3px solid currentColor; border-radius: 50%; display: flex; font-size: 2rem; font-weight: 700; height: 72px; justify-content: center; line-height: 1; padding: 0; width: 72px; }
    .panel p { overflow-wrap: anywhere; }
  `],
})
export class ArkVpackVerifyComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    fits: $localize`:@@mempool.ark.fits:It fits your rule`,
    fitsNot: $localize`:@@mempool.ark.fits-not:It does not fit your rule`,
    unknown: $localize`:@@mempool.ark.unknown:Not known`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  readonly sats = sats;
  readonly note: Record<string, string> = {
    unspent: $localize`:@@mempool.ark.n-unspent:This does not prove that the coin is yours or that you can leave Ark.`, spent: $localize`:@@mempool.ark.n-spent:This shows that it moved, not who moved it.`,
    unknown: $localize`:@@mempool.ark.n-unknown:That does not mean it is gone. Check the ID and try again.`, 'invalid-output': $localize`:@@mempool.ark.n-output:Check the number after the colon.`,
  };
  readonly says: Record<string, string> = { unspent: $localize`:@@mempool.ark.s-unspent:Yes, it is still there`, spent: $localize`:@@mempool.ark.s-spent:No, it was already moved`, unknown: $localize`:@@mempool.ark.s-unknown:We cannot find this coin`, 'invalid-output': $localize`:@@mempool.ark.s-output:That payment has no such coin` };
  outpoint = '';
  descriptor = '';
  loading = false;
  result: any = null;
  error: string | null = null;
  private pending?: Subscription;
  private networkSubscription: Subscription;
  private attempt = 0;
  private destroyed = false;
  constructor(private http: HttpClient, private cd: ChangeDetectorRef, private state: StateService) {
    this.networkSubscription = state.networkChanged$.subscribe(() => { this.invalidate(); this.cd.markForCheck(); });
  }
  invalidate(): void {
    this.attempt++; this.pending?.unsubscribe(); this.pending = undefined;
    this.result = null; this.error = null; this.loading = false;
  }
  private network(): string { return this.state.network || this.state.env.ROOT_NETWORK || 'mainnet'; }
  ngOnDestroy(): void { this.destroyed = true; this.invalidate(); this.networkSubscription.unsubscribe(); }
  verify(): void {
    if (this.destroyed) { return; }
    this.invalidate();
    const attempt = this.attempt, outpoint = this.outpoint.trim(), descriptor = this.descriptor.trim(), network = this.network();
    const current = () => !this.destroyed && attempt === this.attempt && outpoint === this.outpoint.trim() && descriptor === this.descriptor.trim() && network === this.network();
    this.loading = true;
    const prefix = this.state.network && this.state.network !== this.state.env.ROOT_NETWORK ? '/' + this.state.network : '';
    this.pending = this.http.post<any>(prefix + '/api/v1/intelligence/ark/vpack/public-anchors/verify', {
      anchor_outpoint: this.outpoint.trim(), ...(this.descriptor.trim() ? { expected_descriptor: this.descriptor.trim() } : {}),
    }).subscribe({ next: result => {
      if (!current()) { return; }
      if (result?.source?.network !== network || result?.anchor_outpoint?.toLowerCase() !== outpoint.toLowerCase() || !/^[0-9a-f]{64}$/.test(result?.source?.block_hash || '') || !['unspent', 'spent', 'unknown', 'invalid-output'].includes(result.spend_status)
        || !Array.isArray(result.errors) || typeof result.verification_scope !== 'string') {
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
      } else { this.result = result; }
      this.loading = false; this.cd.markForCheck();
    }, error: response => {
      if (!current()) { return; }
      this.error = response?.status === 400 ? $localize`:@@mempool.ark.bad-coin:This is not a coin ID. It is a long code, a colon and a number.` : $localize`:@@mempool.common.off:Not available right now.`;
      this.loading = false; this.cd.markForCheck();
    } });
  }
}
