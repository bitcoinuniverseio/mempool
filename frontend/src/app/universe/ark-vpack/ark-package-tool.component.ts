import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, Input, OnDestroy, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { Subscription } from 'rxjs';
import { failureText } from '@app/universe/page-state/failure-text';

@Component({
  selector: 'app-ark-package-tool', standalone: true, imports: [FactListComponent, CommonModule, FormsModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="!hideInput"><label class="form-label">Paste your Ark backup</label>
    <textarea class="form-control font-monospace mb-3" rows="8" [(ngModel)]="input" (ngModelChange)="invalidate()" aria-label="Ark backup"></textarea></ng-container>
    <ng-container *ngIf="operation.startsWith('exit/')">
      <label class="form-label">Fee rate (sat/vB)</label>
      <input class="form-control mb-3" type="number" aria-label="Fee rate (sat/vB)" min="0.001" max="1000000" [(ngModel)]="feeRate" (ngModelChange)="invalidate()">
      <label class="form-label">Recovery address (optional)</label>
      <input class="form-control mb-3" [(ngModel)]="recoveryAddress" (ngModelChange)="invalidate()" aria-label="Recovery address">
    </ng-container>
    <button class="btn btn-primary" [disabled]="loading || !input.trim()" (click)="run()">{{ loading ? 'Checking…' : label }}</button>
    <p class="alert alert-danger mt-3" *ngIf="error" role="alert">{{ error }}</p>
    <section *ngIf="result" class="mt-3" aria-live="polite">
      <p>{{ result.verification_scope || result.scope }}</p>
      <p>Full Ark protocol verification: Not established · Exit viability: Not established</p>
      <p *ngFor="let warning of result.warnings" class="text-warning">{{ warning }}</p>
      <app-fact-list [record]="result"></app-fact-list>
    </section>`,
})
export class ArkPackageToolComponent implements OnDestroy, OnChanges {
  @Input() operation = 'packages/reconstruct';
  @Input() label = 'Reconstruct Package';
  @Input() hideInput = false;
  @Input() input = '';
  recoveryAddress = ''; feeRate = 25; loading = false; result: any = null; error: string | null = null;
  private attempt = 0; private destroyed = false; private pending?: Subscription; private networkSubscription: Subscription;
  constructor(private http: HttpClient, private state: StateService, private cd: ChangeDetectorRef) {
    this.networkSubscription = state.networkChanged$.subscribe(() => { this.invalidate(); this.cd.markForCheck(); });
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
    catch { this.error = 'Paste a valid Ark backup.'; return; }
    if (request.network && request.network !== network) { this.error = 'This backup is for a different network.'; return; }
    const prefix = this.state.network && this.state.network !== this.state.env.ROOT_NETWORK ? '/' + this.state.network : '';
    this.loading = true;
    const current = () => !this.destroyed && attempt === this.attempt && input === this.input && fee === this.feeRate && recovery === this.recoveryAddress && operation === this.operation;
    this.pending = this.http.post<any>(prefix + '/api/v1/intelligence/ark/vpack/' + operation, { ...request, network, ...(operation.startsWith('exit/') ? { target_feerate_sat_vb: fee, ...(recovery ? { recovery_address: recovery } : {}) } : {}) }).subscribe({
      next: result => {
        if (!current()) return;
        if (result?.anchor?.source?.network !== network || typeof result.vtxo_id !== 'string' || result.protocol_verified !== null || result.exit_viable !== null) this.error = 'The source returned invalid package evidence.';
        else this.result = result;
        this.loading = false; this.cd.markForCheck();
      }, error: response => { if (!current()) return; this.error = failureText(response, 'This backup was refused. Export it again from your wallet.'); this.loading = false; this.cd.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.destroyed = true; this.invalidate(); this.networkSubscription.unsubscribe(); }
}
