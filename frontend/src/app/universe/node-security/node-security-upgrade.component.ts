import {
  Component,
  Inject,
  ChangeDetectorRef,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import {
  NodeSecurityApiService,
  UpgradeWavePlan,
} from './node-security.service';
import { sourceOff } from '@app/universe/page-state/source-off';
import { securityError } from './node-security-evidence.component';
import { NODE_SAFE_STYLES, NodeSafeHeadComponent } from './node-security-look';
@Component({
  selector: 'app-node-security-upgrade',
  standalone: true,
  imports: [CommonModule, FormsModule, NodeSafeHeadComponent],
  template: `
    <div class="container-xl py-4">
      <app-node-safe-head heading="Plan an upgrade"></app-node-safe-head>
      <form class="panel" (ngSubmit)="generatePlan()">
        <div class="pair"><div class="field"><label for="upgrade-from">You have</label><input id="upgrade-from" class="form-control" name="from" maxlength="128" placeholder="28.0" [(ngModel)]="fromVersion" (ngModelChange)="reset()" autocomplete="off" required></div>
          <div class="field"><label for="upgrade-target">You want</label><input id="upgrade-target" class="form-control" name="target" maxlength="128" placeholder="29.0" [(ngModel)]="targetVersion" (ngModelChange)="reset()" autocomplete="off" required></div></div>
        <button class="btn btn-primary wide" [disabled]="generating || !fromVersion.trim() || !targetVersion.trim()">{{ generating ? 'Checking…' : 'Show me the steps' }}</button>
        <p class="quiet">Nothing changes on your node.</p>
        <ng-container *ngIf="loadError"><p role="alert"><b>{{ loadError }}</b></p><a *ngIf="off" class="btn btn-outline-primary" href="https://bitcoincore.org/en/releases/" target="_blank" rel="noopener noreferrer">Read the release notes<span class="visually-hidden"> (opens a new tab)</span></a></ng-container>
      </form>
      <section *ngIf="plan" class="panel" aria-live="polite">
        <h2>{{ plan.from_version }} to {{ plan.target_version }}</h2>
        <p *ngIf="plan.intermediate_versions_required.length">Install these first: <b>{{ plan.intermediate_versions_required.join(', ') }}</b></p>
        <p>About {{ plan.estimated_downtime_seconds | number }} seconds offline</p>
        <ul *ngIf="plan.configuration_changes_required.length" class="cards"><li *ngFor="let c of plan.configuration_changes_required"><b>{{ c.option }}</b><span>{{ c.notes }}</span></li></ul>
        <ol class="cards"><li *ngFor="let s of plan.canary_stages"><b>Step {{ s.stage_number }}</b><span>{{ s.node_ids.join(', ') }}</span><span class="quiet">Then wait {{ s.verification_wait_minutes }} minutes</span></li></ol>
        <p class="note">To go back: {{ plan.rollback_boundary }}</p>
      </section>
    </div>
  `,
  styles: [NODE_SAFE_STYLES, `.pair { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }`],
})
export class NodeSecurityUpgradeComponent implements OnInit, OnDestroy {
  fromVersion = '';
  targetVersion = '';
  generating = false;
  plan: UpgradeWavePlan | null = null;
  loadError: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  private request?: Subscription;
  private network?: Subscription;
  constructor(
    @Inject(NodeSecurityApiService) private api: NodeSecurityApiService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef
  ) {}
  ngOnInit(): void {
    this.network = this.api.network$.subscribe(() => this.reset());
  }
  reset(): void {
    this.request?.unsubscribe();
    this.plan = null;
    this.loadError = null;
    this.off = false;
    this.generating = false;
    this.cdr.markForCheck();
  }
  generatePlan(): void {
    this.reset();
    const from_version = this.fromVersion.trim(),
      target_version = this.targetVersion.trim();
    if (
      !from_version ||
      !target_version ||
      from_version.length > 128 ||
      target_version.length > 128
    ) {
      this.loadError =
        'Fill in both versions.';
      return;
    }
    this.generating = true;
    this.request = this.api
      .createUpgradePlan$({ from_version, target_version })
      .subscribe({
        next: (p) => {
          this.plan = p;
          this.generating = false;
          this.cdr.markForCheck();
        },
        error: (e) => {
          this.off = sourceOff(e);
          this.loadError = this.off ? 'We cannot plan this for you yet.' : securityError(e);
          this.generating = false;
          this.cdr.markForCheck();
        },
      });
  }
  ngOnDestroy(): void {
    this.reset();
    this.network?.unsubscribe();
  }
}
