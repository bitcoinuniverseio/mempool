import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { catchError, firstValueFrom, from, map, mergeMap, of, Subject, takeUntil, timeout, toArray } from 'rxjs';
import { Transaction } from '@interfaces/electrs.interface';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { protocolName } from '@app/universe/asset-inventory/asset-inventory.view';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { BumpPlan } from './mempool-intelligence.types';
import { BumpSafety, readBumpSafety$, spendsThroughScript } from './bump-safety';
import type { BumpPsbt, BumpPsbtProblem } from './bump-psbt';
import { formatSats } from './cluster-format';

const WAIT_MS = 25_000;

/**
 * The step for a wallet without a "Speed up" button: a file it can open, check
 * and sign.
 *
 * Nothing starts before the reader asks. The address that pays is never
 * preselected, because the largest amount often belongs to the person being
 * paid. What the payment carries, or what could not be checked, is said first
 * and needs a yes.
 */
@Component({
  selector: 'app-bump-file',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  templateUrl: './bump-file.component.html',
  styleUrls: ['./bump-file.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BumpFileComponent implements OnChanges, OnDestroy {
  @Input() plan!: BumpPlan;
  @Input() route: 'replace' | 'child' = 'replace';

  step: 'closed' | 'reading' | 'ready' | 'making' | 'done' | 'stopped' = 'closed';
  tx: Transaction | null = null;
  safety: BumpSafety | null = null;
  choices: number[] = [];
  payFrom: number | null = null;
  acknowledged = false;
  file: BumpPsbt | null = null;
  problem: string | null = null;
  canRetry = false;
  copied = false;
  /** Ends every request of the plan that was shown before. */
  private left$ = new Subject<void>();

  constructor(private electrs: ElectrsApiService, private api: UniverseApiService, private cd: ChangeDetectorRef) {}

  ngOnChanges(): void { this.reset(); }
  ngOnDestroy(): void { this.left$.next(); }

  get canMake(): boolean {
    return this.step === 'ready' && (this.route === 'child' || this.payFrom !== null) && (this.safety?.tier === 'plain' || this.acknowledged);
  }

  get childAddress(): string {
    const index = this.plan.cpfp.spendOutputIndex;
    return (index !== null && this.tx?.vout[index]?.scriptpubkey_address) || `#${index}`;
  }

  get checked(): string { return (this.safety?.checkedProtocolIds ?? []).map(id => protocolName(id)).join(', '); }

  protocol(id: string): string { return protocolName(id); }
  sats(value: number): string { return formatSats(value); }
  trackByIndex(index: number): number { return index; }

  private reset(): void {
    this.left$.next(); this.left$ = new Subject<void>();
    this.step = 'closed'; this.tx = null; this.safety = null; this.choices = []; this.payFrom = null;
    this.acknowledged = false; this.file = null; this.problem = null; this.canRetry = false; this.copied = false;
    this.cd.markForCheck();
  }

  async open(): Promise<void> {
    this.reset();
    const left$ = this.left$, plan = this.plan;
    this.step = 'reading';
    try {
      const [builder, read] = await Promise.all([
        import('./bump-psbt'),
        firstValueFrom(this.electrs.getTransaction$(plan.txid).pipe(
          mergeMap(tx => readBumpSafety$(this.api, tx).pipe(map(safety => ({ tx, safety })))),
          timeout(WAIT_MS), catchError(() => of(null)), takeUntil(left$),
        ), { defaultValue: null }),
      ]);
      if (left$ !== this.left$) { return; }
      if (!read) { this.stop($localize`:@@mempool.bump.file-not-read:We could not read this payment right now.`, true); return; }
      if (read.tx.txid !== plan.txid || read.tx.fee !== plan.currentFeeSats || read.tx.status?.confirmed) { this.stop(this.words('plan-outdated')); return; }
      this.tx = read.tx; this.safety = read.safety;
      if (this.route === 'replace') {
        if (read.tx.vin.some(spendsThroughScript)) { this.stop(this.words('script-input')); return; }
        this.choices = builder.outputsThatCanPay(read.tx, plan);
        if (!this.choices.length) { this.stop(this.words('output-too-small')); return; }
      }
      this.step = 'ready';
    } catch {
      if (left$ === this.left$) { this.stop(this.words('not-readable'), true); }
    }
    this.cd.markForCheck();
  }

  pick(index: number): void { this.payFrom = index; this.cd.markForCheck(); }

  async make(): Promise<void> {
    if (!this.canMake || !this.tx || !this.safety) { return; }
    const left$ = this.left$;
    this.step = 'making';
    const builder = await import('./bump-psbt');
    const request = { tx: this.tx, plan: this.plan, safety: this.safety, acknowledged: this.acknowledged };
    const build = (previous?: ReadonlyMap<string, string>): BumpPsbt => this.route === 'replace'
      ? builder.buildReplacement({ ...request, payFrom: this.payFrom, previous }) : builder.buildChild({ ...request, previous });
    try {
      try { this.done(left$, build()); } catch (error) {
        // Older coins can only be signed next to the payment that made them.
        if (!(error instanceof builder.BumpPsbtError) || error.problem !== 'needs-previous-transactions') { throw error; }
        const previous = await this.readPrevious(error.txids, left$);
        if (left$ !== this.left$) { return; }
        if (!previous) { this.stop($localize`:@@mempool.bump.file-not-read:We could not read this payment right now.`, true); return; }
        this.done(left$, build(previous));
      }
    } catch (error) {
      if (left$ === this.left$) { this.stop(this.words(error instanceof builder.BumpPsbtError ? error.problem : 'not-readable')); }
    }
  }

  private readPrevious(txids: readonly string[], left$: Subject<void>): Promise<Map<string, string> | null> {
    return firstValueFrom(from(txids).pipe(
      mergeMap(txid => this.electrs.getTransactionHex$(txid).pipe(map(raw => [txid, raw.trim()] as [string, string])), 3),
      toArray(), map(all => new Map(all)), timeout(WAIT_MS), catchError(() => of(null)), takeUntil(left$),
    ), { defaultValue: null });
  }

  private done(left$: Subject<void>, file: BumpPsbt): void {
    if (left$ !== this.left$) { return; }
    this.file = file; this.step = 'done'; this.cd.markForCheck();
  }

  private stop(problem: string, canRetry = false): void {
    this.problem = problem; this.canRetry = canRetry; this.step = 'stopped'; this.cd.markForCheck();
  }

  private words(problem: BumpPsbtProblem): string {
    switch (problem) {
      case 'plan-outdated': case 'route-closed': return $localize`:@@mempool.bump.file-outdated:This payment has changed. Reload the page.`;
      case 'output-cannot-pay': case 'output-too-small': return $localize`:@@mempool.bump.file-small:No address in it has enough left to pay this fee. Try a slower speed.`;
      case 'script-input': return $localize`:@@mempool.bump.file-script:This payment has special rules. Only the app that made it can speed it up.`;
      default: return $localize`:@@mempool.bump.file-failed:We could not make a file for this payment.`;
    }
  }

  download(): void {
    if (!this.file) { return; }
    const bytes = Uint8Array.from(atob(this.file.base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = this.file.fileName; anchor.click();
    URL.revokeObjectURL(url);
  }

  async copy(): Promise<void> {
    if (!this.file) { return; }
    try { await navigator.clipboard.writeText(this.file.base64); this.copied = true; } catch { this.copied = false; }
    this.cd.markForCheck();
  }
}
