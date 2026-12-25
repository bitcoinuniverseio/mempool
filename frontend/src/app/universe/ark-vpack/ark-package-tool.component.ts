import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, Input, OnDestroy, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { Subscription } from 'rxjs';
import { failureText } from '@app/universe/page-state/failure-text';
import { ARK_STYLES, ArkFileComponent, ExitSummary, exitSummary, sats, saveFile } from './ark-look';

@Component({
  selector: 'app-ark-package-tool', standalone: true, imports: [FactListComponent, CommonModule, FormsModule, ArkFileComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-ark-file *ngIf="!hideInput" [text]="input" (textChange)="input = $event; invalidate()"></app-ark-file>
    <ng-container *ngIf="leaving">
      <div class="field"><label for="ark-recovery">Your Bitcoin address</label><input id="ark-recovery" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Send it here" [(ngModel)]="recoveryAddress" (ngModelChange)="invalidate()"></div>
      <div class="field"><label for="ark-fee">Fee, in sats per byte</label>
        <div class="fee"><input id="ark-fee" class="form-control" type="number" inputmode="decimal" min="0.001" max="1000000" [(ngModel)]="feeRate" (ngModelChange)="feeChosen = true; invalidate()"><button *ngFor="let f of feeChoices" type="button" class="btn" [class.btn-primary]="feeRate === f.rate" [class.btn-outline-primary]="feeRate !== f.rate" [attr.aria-pressed]="feeRate === f.rate" [attr.aria-label]="f.name === 'Today' ? null : f.name + ' the fee of today'" (click)="feeRate = f.rate; feeChosen = true; invalidate()">{{ f.name }}</button></div>
      </div>
    </ng-container>
    <button type="button" class="btn btn-primary wide" [disabled]="loading || !input.trim() || leaving && !(feeRate > 0)" (click)="run()">{{ loading ? 'Checking…' : label }}</button>
    <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
    <section *ngIf="result" class="answer" aria-live="polite">
      <ng-container *ngIf="leaving && summary as s">
        <p>You would get</p>
        <p class="big">{{ s.gets === null ? 'Not known yet' : sats(s.gets) }}</p>
        <p *ngIf="s.gets === null && !recoveryAddress.trim()">Add your Bitcoin address to see it.</p>
        <ul class="facts"><li><span>Fee from your coin</span><span>{{ sats(s.fee) }}</span></li><li><span>Extra fee you add</span><span>{{ sats(s.extra) }}</span></li><li><span>Payments to send</span><span>{{ s.sends ?? 'Not known' }}</span></li><li><span>Wait before the last one</span><span>{{ s.wait }}</span></li></ul>
        <button *ngIf="s.psbt" type="button" class="btn btn-outline-primary wide" (click)="savePsbt(s.psbt)">Save the last payment to sign</button>
        <p class="note"><b>This is only a plan.</b><br>Nothing was sent. We cannot promise it works.</p>
      </ng-container>
      <ng-container *ngIf="!leaving">
        <h2 class="good">{{ result.package ? 'Converted' : 'Rebuilt' }}</h2>
        <button type="button" class="btn btn-primary wide" (click)="saveResult()">Save the file</button>
        <p class="note">Your coins did not move. Keep your old backup too.</p>
      </ng-container>
      <details><summary>Details</summary><div class="scope"><p>{{ result.verification_scope || result.scope }}</p><p *ngFor="let warning of result.warnings">{{ warning }}</p></div><app-fact-list [record]="result"></app-fact-list></details>
    </section>
  `,
  styles: [ARK_STYLES, `
    :host { display: grid; gap: 20px; width: 100%; }
    .fee { display: flex; flex-wrap: wrap; gap: 8px; }
    .fee input { flex: 1 1 100%; }
    .fee .btn { flex: 1 1 0; padding-inline: 8px; white-space: nowrap; }
    .answer { display: grid; gap: 16px; justify-items: center; }
    .scope { color: var(--u-text-secondary); display: grid; gap: 8px; margin-bottom: 12px; text-align: left; }
  `],
})
export class ArkPackageToolComponent implements OnDestroy, OnChanges {
  readonly sats = sats;
  feeChosen = false;
  /** Today's fee, and what happens when everyone wants out at once. */
  feeChoices: { name: string; rate: number }[] = [];
  private feeSubscription?: Subscription;
  get leaving(): boolean { return this.operation.startsWith('exit/'); }
  get summary(): ExitSummary { return exitSummary(this.result); }
  savePsbt(base64: string): void { try { saveFile('ark-exit.psbt', Uint8Array.from(atob(base64), c => c.charCodeAt(0)), 'application/octet-stream'); } catch { this.error = 'Could not save this file.'; } }
  saveResult(): void { saveFile('ark-backup.json', JSON.stringify(this.result.package ?? this.result, null, 2)); }
  @Input() operation = 'packages/reconstruct';
  @Input() label = 'Reconstruct Package';
  @Input() hideInput = false;
  @Input() input = '';
  recoveryAddress = ''; feeRate = 25; loading = false; result: any = null; error: string | null = null;
  private attempt = 0; private destroyed = false; private pending?: Subscription; private networkSubscription: Subscription;
  constructor(private http: HttpClient, private state: StateService, private cd: ChangeDetectorRef) {
    this.networkSubscription = state.networkChanged$.subscribe(() => { this.invalidate(); this.cd.markForCheck(); });
    this.feeSubscription = state.recommendedFees$?.subscribe(fees => this.today(fees?.fastestFee));
  }
  /** Starts at today's fee instead of a fixed one, but never touches a fee the person chose or an answer they are reading. */
  private today(rate: number | undefined): void {
    if (typeof rate !== 'number' || !(rate > 0)) { return; }
    this.feeChoices = [{ name: 'Today', rate }, { name: '× 5', rate: rate * 5 }, { name: '× 20', rate: rate * 20 }];
    if (!this.feeChosen && !this.loading && !this.result) { this.feeRate = rate; }
    this.cd.markForCheck();
  }
  ngOnChanges(): void { this.invalidate(); }
  invalidate(): void { this.attempt++; this.pending?.unsubscribe(); this.pending = undefined; this.loading = false; this.result = null; this.error = null; }
  run(): void {
    if (this.destroyed) return;
    this.invalidate();
    const input = this.input, operation = this.operation, fee = this.feeRate, recovery = this.recoveryAddress, attempt = this.attempt;
    const network = this.state.network || this.state.env.ROOT_NETWORK || 'mainnet';
    let request: any;
    try { request = JSON.parse(input); if (!request || typeof request !== 'object' || Array.isArray(request)) throw Error(); }
    catch { this.error = 'This is not an Ark backup.'; return; }
    if (request.network && request.network !== network) { this.error = 'This backup is for a different network.'; return; }
    const prefix = this.state.network && this.state.network !== this.state.env.ROOT_NETWORK ? '/' + this.state.network : '';
    this.loading = true;
    const current = () => !this.destroyed && attempt === this.attempt && input === this.input && fee === this.feeRate && recovery === this.recoveryAddress && operation === this.operation;
    this.pending = this.http.post<any>(prefix + '/api/v1/intelligence/ark/vpack/' + operation, { ...request, network, ...(operation.startsWith('exit/') ? { target_feerate_sat_vb: fee, ...(recovery ? { recovery_address: recovery } : {}) } : {}) }).subscribe({
      next: result => {
        if (!current()) return;
        if (result?.anchor?.source?.network !== network || typeof result.vtxo_id !== 'string' || result.protocol_verified !== null || result.exit_viable !== null) this.error = 'Not available right now.';
        else this.result = result;
        this.loading = false; this.cd.markForCheck();
      }, error: response => { if (!current()) return; this.error = response?.error?.code === 'unavailable-reconstructor' ? (this.leaving ? 'We cannot plan this yet. Look for Exit in your Ark wallet.' : 'We cannot do this yet.') : failureText(response, 'This backup was refused. Export it again from your wallet.'); this.loading = false; this.cd.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.destroyed = true; this.invalidate(); this.networkSubscription.unsubscribe(); this.feeSubscription?.unsubscribe(); }
}
