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
      <app-ark-head heading="Is my coin still there?"></app-ark-head>
      <section class="panel">
        <div class="field"><label for="ark-anchor">Coin ID from your Ark wallet</label><input id="ark-anchor" type="text" class="form-control" placeholder="Code, colon, number" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="outpoint" (ngModelChange)="invalidate()"></div>
        <button type="button" class="btn btn-primary wide" [disabled]="loading || !outpoint.trim()" (click)="verify()">{{ loading ? 'Checking…' : 'Check' }}</button>
        <details><summary>Compare with an address rule</summary><div class="field"><label for="ark-descriptor">Rule from your wallet</label><textarea id="ark-descriptor" class="form-control" rows="3" autocomplete="off" spellcheck="false" placeholder="tr(...) or wsh(...)" [(ngModel)]="descriptor" (ngModelChange)="invalidate()"></textarea></div></details>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      </section>
      <div aria-live="polite">
        <section *ngIf="result as r" class="panel">
          <span class="mark" [class.good]="r.spend_status === 'unspent'" [class.bad]="r.spend_status === 'spent' || r.spend_status === 'invalid-output'" aria-hidden="true">{{ r.spend_status === 'unspent' ? '✓' : r.spend_status === 'unknown' ? '?' : '×' }}</span>
          <h2>{{ says[r.spend_status] }}</h2>
          <p *ngIf="r.amount_sats !== null && r.amount_sats !== undefined" class="big">{{ sats(r.amount_sats) }}</p>
          <p *ngIf="r.spend_status === 'unspent' && r.exists_onchain === false">It is not in a block yet.</p>
          <p *ngIf="r.commitment_matches !== null" [class.good]="r.commitment_matches" [class.bad]="!r.commitment_matches">{{ r.commitment_matches ? 'It fits your rule' : 'It does not fit your rule' }}</p>
          <p class="note">{{ note[r.spend_status] }}</p>
          <a *ngIf="r.exists_onchain !== null" class="btn btn-outline-primary" [routerLink]="['/tx' | relativeUrl, r.anchor_outpoint.split(':')[0]]">See the payment</a>
          <details><summary>Details</summary><dl class="more"><dt>Blocks on top</dt><dd>{{ r.confirmations ?? 'Not known' }}</dd><dt>Script</dt><dd>{{ r.script_pub_key ?? 'Not known' }}</dd><dt>Seen at block</dt><dd>{{ r.source.block_hash }}</dd><dt>Seen at</dt><dd>{{ r.source.observed_at | date:'medium' }}</dd><dt>What was checked</dt><dd>{{ r.verification_scope }}</dd><ng-container *ngFor="let issue of r.errors"><dt>Note</dt><dd>{{ issue }}</dd></ng-container></dl></details>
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
  readonly sats = sats;
  readonly note: Record<string, string> = {
    unspent: 'This does not prove that the coin is yours or that you can leave Ark.', spent: 'This shows that it moved, not who moved it.',
    unknown: 'That does not mean it is gone. Check the ID and try again.', 'invalid-output': 'Check the number after the colon.',
  };
  readonly says: Record<string, string> = { unspent: 'Yes, it is still there', spent: 'No, it was already moved', unknown: 'We cannot find this coin', 'invalid-output': 'That payment has no such coin' };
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
        this.error = 'Not available right now.';
      } else { this.result = result; }
      this.loading = false; this.cd.markForCheck();
    }, error: response => {
      if (!current()) { return; }
      this.error = response?.status === 400 ? 'This is not a coin ID. It is a long code, a colon and a number.' : 'Not available right now.';
      this.loading = false; this.cd.markForCheck();
    } });
  }
}
