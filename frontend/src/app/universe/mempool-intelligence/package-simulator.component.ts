import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, distinctUntilChanged, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { rawTransactionId } from '../private-submission/submission-validation';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { PackageSimulation } from './mempool-intelligence.types';
import {
  formatOptionalFeerate,
  Headline,
  headlineFor,
  MAX_PACKAGE_SIZE,
  splitRawTransactions,
} from './package-input';
import { QueuePicture, queueFor, Verdict, verdictFor } from './package-view';
import { formatFeerate, formatSats, formatVsize, shorten } from './cluster-format';
import { looksLikeSecret } from '@app/universe/workbench/psbt-inspect';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * What this node would do with a package, before it is sent to one.
 *
 * The node answers the question that matters, through `testmempoolaccept`.
 * What this page adds is everything that answer leaves out: which transaction
 * is in the way, how much a replacement is short by, how the package groups,
 * and where that group would sit in the mempool as it stands.
 *
 * Nothing here broadcasts. Testing a package and sending one are different
 * actions and this page only does the first, so a paste can be examined
 * without committing to it.
 */
@Component({
  selector: 'app-package-simulator',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, FormsModule, RouterModule],
  templateUrl: './package-simulator.component.html',
  styleUrls: ['./package-simulator.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PackageSimulatorComponent implements OnInit, OnDestroy {
  input = '';
  simulation: PackageSimulation | null = null;
  headline: Headline | null = null;
  verdict: Verdict | null = null;
  queue: QueuePicture | null = null;
  /** Set when the paste could not be read, before anything was sent. */
  inputError: string | null = null;
  /** Set when the request failed, carrying what the server said. */
  requestError: string | null = null;
  secretWarning: string | null = null;
  running = false;

  readonly maxPackageSize = MAX_PACKAGE_SIZE;

  private subscription: Subscription | null = null;
  private networkSubscription?: Subscription;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private cd: ChangeDetectorRef,
    private network: StateService,
  ) {}

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@mempool.simulate.title:Test before you send`);
    this.networkSubscription=this.network.networkChanged$.pipe(startWith(this.network.network),distinctUntilChanged()).subscribe(()=>this.clear());
  }

  ngOnDestroy(): void {
    this.reset();this.networkSubscription?.unsubscribe();
  }

  /**
   * Reads the box and asks the node.
   *
   * The secret check runs first. This page does send what is pasted to the
   * server, unlike the PSBT workbench, so a mistaken paste of key material
   * has to be stopped before the request and not after it.
   */
  run(): void {
    this.reset();
    if (this.input.length>4000000) {this.inputError=$localize`:@@mempool.sim-say.that-is-too-large-to-test:That is too large to test.`;return;}
    const secret = looksLikeSecret(this.input);
    if (secret) {
      this.secretWarning = secret;
      this.input = '';
      return;
    }
    const split = splitRawTransactions(this.input);
    if (split.error) {
      this.inputError = split.error;
      return;
    }
    let expected: Set<string>;
    try {expected=new Set(split.rawTxs.map(rawTransactionId));if(expected.size!==split.rawTxs.length)throw Error('Duplicate transaction identity.');}
    catch {this.inputError=$localize`:@@mempool.sim-say.this-is-not-a-complete-transaction:This is not a complete transaction.`;return;}
    this.running = true;
    this.subscription?.unsubscribe();
    this.subscription = this.api.simulatePackage$(split.rawTxs).subscribe({
      next: (simulation) => {
        if (!simulation || typeof simulation.accepted!=='boolean' || !Array.isArray(simulation.transactions) || simulation.transactions.length!==expected.size ||
          new Set(simulation.transactions.map(tx=>tx?.txid)).size!==expected.size || simulation.transactions.some(tx=>!tx||!expected.has(tx.txid)||typeof tx.allowed!=='boolean') ||
          simulation.accepted&&simulation.transactions.some(tx=>tx.allowed!==true)) {
          this.running=false;this.requestError=$localize`:@@mempool.common.off:Not available right now.`;this.cd.markForCheck();return;
        }
        this.simulation = simulation;
        this.headline = headlineFor(simulation);
        this.verdict = verdictFor(simulation, this.headline);
        this.queue = queueFor(simulation);
        this.running = false;
        this.showAnswer();
        this.cd.markForCheck();
      },
      error: () => {
        this.running = false;
        this.requestError = $localize`:@@mempool.simulate.failed:Not available right now. Try again.`;
        this.cd.markForCheck();
      },
    });
  }

  /** On a phone the answer starts below the form, so go to it once drawn. */
  private showAnswer(): void {
    setTimeout(() => {
      if (!this.simulation || typeof document === 'undefined') { return; }
      const heading = document.getElementById('package-answer');
      heading?.focus({ preventScroll: true });
      heading?.closest('section')?.scrollIntoView?.({ block: 'start' });
    });
  }

  clear(): void {
    this.input = '';
    this.reset();
  }

  reset(): void {
    this.subscription?.unsubscribe();this.subscription=null;this.running=false;
    this.simulation = null;
    this.headline = null;
    this.verdict = null;
    this.queue = null;
    this.inputError = null;
    this.requestError = null;
    this.secretWarning = null;
    this.cd.markForCheck();
  }

  sats(value: number | null): string {
    return value === null ? $localize`:@@mempool.simulate.fee-unknown:unknown` : formatSats(value);
  }

  vsize(value: number): string {
    return formatVsize(value);
  }

  rate(value: number | null): string {
    return formatOptionalFeerate(value);
  }

  exactRate(value: number): string {
    return formatFeerate(value);
  }

  short(value: string): string {
    return shorten(value);
  }

  trackByTxid(_index: number, tx: { txid: string }): string {
    return tx.txid;
  }

  trackByOutpoint(_index: number, conflict: { outpoint: string }): string {
    return conflict.outpoint;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
