import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { simulateSwapRollback, SwapSimulationInput } from './swaps-simulation';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-simulate',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SharedModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ['.text-muted { color: var(--u-text-muted) !important; }'],
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <h1>Try a swap refund</h1>
        <p class="text-muted">See how a chain rollback would affect a swap refund.</p>
        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/swaps' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/swaps/submarine' | relativeUrl">Submarine</a>
          <a class="nav-link" [routerLink]="'/swaps/reverse' | relativeUrl">Reverse</a>
          <a class="nav-link" [routerLink]="'/swaps/chain' | relativeUrl">Chain</a>
          <a class="nav-link" [routerLink]="'/swaps/providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/swaps/inspect' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/swaps/recover' | relativeUrl">Recover</a>
          <a class="nav-link active" [routerLink]="'/swaps/simulate' | relativeUrl">Try it</a>
        </nav>
      </header>

      <form class="card p-4 bg-body-tertiary border" (ngSubmit)="run()">
        <h2 class="h5">Your numbers</h2>
        <p class="small text-muted">A what-if, not a forecast.</p>
        <div class="row">
          <div class="col-md-6 mb-3"><label for="sim-height">Current block height</label><input id="sim-height" type="number" class="form-control" name="currentHeight" [(ngModel)]="input.currentHeight" (ngModelChange)="clear()" min="1" step="1" required></div>
          <div class="col-md-6 mb-3"><label for="sim-lockup">Lockup block height</label><input id="sim-lockup" type="number" class="form-control" name="lockupHeight" [(ngModel)]="input.lockupHeight" (ngModelChange)="clear()" min="1" step="1" required></div>
          <div class="col-md-6 mb-3"><label for="sim-timeout">Refund unlock height</label><input id="sim-timeout" type="number" class="form-control" name="timeoutHeight" [(ngModel)]="input.timeoutHeight" (ngModelChange)="clear()" min="1" step="1" required></div>
          <div class="col-md-6 mb-3"><label for="sim-depth">Rollback depth (blocks)</label><input id="sim-depth" type="number" class="form-control" name="depth" [(ngModel)]="input.depth" (ngModelChange)="clear()" min="0" step="1" required></div>
          <div class="col-md-6 mb-3"><label for="sim-fee">Fee rate (sat/vB)</label><input id="sim-fee" type="number" class="form-control" name="feeRate" [(ngModel)]="input.feeRate" (ngModelChange)="clear()" min="0.01" step="0.01" required></div>
          <div class="col-md-6 mb-3"><label for="sim-threshold">Fee limit (sat/vB)</label><input id="sim-threshold" type="number" class="form-control" name="feeThreshold" [(ngModel)]="input.feeThreshold" (ngModelChange)="clear()" min="0.01" step="0.01" required></div>
        </div>
        <button class="btn btn-outline-primary align-self-start" type="submit">Run</button>
      </form>
      <p *ngIf="error" class="alert alert-danger mt-3" role="alert">{{ error }}</p>
      <section *ngIf="result" class="card p-4 mt-3" aria-live="polite">
        <h2 class="h5">Result</h2>
        <p>Rollback to block {{ result.ancestorHeight }}. Lockup confirmations left: {{ result.confirmations }}.</p>
        <p>{{ result.lockupDisplaced ? 'The lockup is undone.' : 'The lockup stays.' }}</p>
        <p>Refund {{ result.refundHeightSatisfied ? 'available' : 'not yet available' }}. Blocks to wait: {{ result.blocksUntilRefund }}.</p>
        <p>Fee is {{ result.belowHypotheticalFeeThreshold ? 'below' : 'at or above' }} your limit.</p>
        <p class="small text-muted">Example only. Not real chain data.</p>
      </section>
    </div>
  `,
})
export class SwapsSimulateComponent {
  input: SwapSimulationInput = { currentHeight: 200, lockupHeight: 198, timeoutHeight: 200, depth: 3, feeRate: 10, feeThreshold: 45 };
  result: ReturnType<typeof simulateSwapRollback> | null = null;
  error = '';
  clear(): void { this.result = null; this.error = ''; }
  run(): void { this.clear(); try { this.result = simulateSwapRollback(this.input); } catch (e) { this.error = e instanceof Error ? e.message : 'Invalid simulation parameters.'; } }
}