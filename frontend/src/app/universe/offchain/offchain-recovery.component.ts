import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OFFCHAIN_STYLES, OffchainHeadComponent } from './offchain-look';

/** Block heights stop well below this; larger lock times are dates. */
const DATES_START = 500_000_000;

/** Blocks still to wait, 0 when the block has passed, or null when there is no answer. */
export function blocksToWait(unlock: number | null, tip: number | null): number | null {
  if (!Number.isInteger(unlock) || unlock <= 0 || unlock >= DATES_START || !Number.isInteger(tip) || tip < 0) { return null; }
  return Math.max(0, unlock - tip);
}

/** About how long, at ten minutes a block. */
export function aboutHowLong(blocks: number): string {
  const hours = blocks / 6, days = Math.round(hours / 24);
  if (hours < 1) { return 'less than an hour'; }
  if (hours < 36) { return `about ${Math.round(hours)} ${Math.round(hours) === 1 ? 'hour' : 'hours'}`; }
  return `about ${days.toLocaleString('en-US')} days`;
}

/**
 * The server cannot say more from a number alone, so this page does the one sum
 * that helps, on this device, and sends people to where the file is opened.
 */
@Component({
  selector: 'app-offchain-recovery',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule, OffchainHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-offchain-head heading="Get your coins back" i18n-heading="@@mempool.off-back.get-your-coins-back"></app-offchain-head>
      <section class="panel">
        <svg class="steps" viewBox="0 0 340 90" role="img" aria-label="Find your backup file, wait for its block, then send it." i18n-aria-label="@@mempool.off-back.find-your-backup-file-wait-for-its"><path d="M22 10h34l14 14v56H22zM56 10v14h14M34 44h24M34 58h24" /><path class="hot" d="M88 45h36M116 37l8 8-8 8M216 45h36M244 37l8 8-8 8" /><circle class="hot fill" cx="170" cy="45" r="32" /><path class="hot" d="M170 26v20l13 8" /><path d="m268 44 50-24-18 52-12-20z" /></svg>
        <ol><li i18n="@@mempool.off-back.backup-file">Backup file</li><li i18n="@@mempool.vault-plan.wait">Wait</li><li i18n="@@mempool.off-back.send-it">Send it</li></ol>
        <form (ngSubmit)="done()">
          <label for="offchain-recovery-locktime" i18n="@@mempool.off-back.unlock-block-in-your-backup">Unlock block in your backup</label>
          <input id="offchain-recovery-locktime" name="unlock" type="number" inputmode="numeric" min="1" step="1" class="form-control" placeholder="Block number" i18n-placeholder="@@mempool.off-back.block-number" [(ngModel)]="locktimeHeight">
        </form>
        <div class="answer" aria-live="polite">
          <ng-container *ngIf="wait !== null">
            <h2 [class.good]="wait === 0">{{ wait === 0 ? 'The wait is over' : 'Wait ' + (wait | number) + (wait === 1 ? ' more block' : ' more blocks') }}</h2>
            <p>{{ wait === 0 ? 'You can send your backup, if the coins are still there.' : 'That is ' + howLong + '.' }}</p>
          </ng-container>
          <p *ngIf="!locktimeHeight && tip !== null" i18n="@@mempool.off-back.newest-block-n">Newest block: {{ tip | number }}</p>
          <p *ngIf="locktimeHeight && wait === null">{{ tip === null ? 'Finding the newest block…' : 'That is not a block number.' }}</p>
        </div>
        <a *ngIf="wait === 0" class="btn btn-primary" [routerLink]="'/tx/push' | relativeUrl" i18n="@@mempool.off-back.go-to-the-send-page">Go to the send page</a>
        <a class="btn" [class.btn-primary]="wait !== 0" [class.btn-outline-secondary]="wait === 0" [routerLink]="'/offchain/statechains/verify' | relativeUrl" i18n="@@mempool.off-back.check-my-backup">Check my backup</a>
      </section>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    .steps { color: var(--u-text-secondary); fill: none; max-width: 440px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-brand-subtle); }
    ol { display: grid; font-weight: 600; grid-template-columns: repeat(3, 1fr); list-style: none; margin: -8px 0 0; max-width: 440px; padding: 0; width: 100%; }
    .answer { align-content: center; display: grid; gap: 4px; min-height: 60px; }
  `],
})
export class OffchainRecoveryComponent implements OnDestroy {
  locktimeHeight: number | null = null;
  tip: number | null = null;
  private sub: Subscription;

  constructor(state: StateService, cdr: ChangeDetectorRef) {
    // It says -1 when the network changes, until that network's newest block is known.
    this.sub = state.chainTip$.subscribe(height => { this.tip = height >= 0 ? height : null; cdr.markForCheck(); });
  }
  get wait(): number | null { return blocksToWait(this.locktimeHeight, this.tip); }
  get howLong(): string { return aboutHowLong(this.wait ?? 0); }
  /** Enter closes the phone keyboard; the answer is already there. */
  done(): void { (document.activeElement as HTMLElement | null)?.blur(); }
  ngOnDestroy(): void { this.sub.unsubscribe(); }
}
