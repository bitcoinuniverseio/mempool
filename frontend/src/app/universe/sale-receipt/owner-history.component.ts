import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, defer, expand, from, map, switchMap, take, EMPTY, Observable } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { shortenIdentifier } from '@app/universe/universe-evidence';
import { parsePlace, saleAmount } from './last-sale.component';
import type { HistoryEnd, HistoryStep, OwnerChange, Place } from './owner-history';

/** Transactions read per press. Each one is a request, so a long trail is read in parts. */
export const STEPS_PER_PRESS = 8;

/**
 * Every sale and move of an inscription, newest first, read back from where it
 * is now to the transaction that created it. Reads nothing until asked.
 */
@Component({
  selector: 'app-universe-owner-history',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  templateUrl: './owner-history.component.html',
  styleUrls: ['../address-activity/address-activity.component.scss', './owner-history.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerHistoryComponent implements OnChanges, OnDestroy {
  @Input() satpoint: string | null | undefined;
  /** The transaction that made the inscription, where the trail ends. */
  @Input() createdIn = '';
  /** Set when a link points here, as from an item in the market. */
  @Input() opensItself = false;

  readonly shorten = shortenIdentifier;
  readonly amount = saleAmount;
  readonly mode$ = this.state.viewAmountMode$;

  opened = false;
  reading = false;
  failed = false;
  changes: OwnerChange[] = [];
  end: HistoryEnd | null = null;
  createdTime: number | null = null;
  next: Place | null = null;

  private reads?: Subscription;

  constructor(private electrs: ElectrsApiService, private state: StateService, private cdr: ChangeDetectorRef, private host: ElementRef<HTMLElement>) {}

  ngOnChanges({ satpoint }: SimpleChanges): void {
    if (!satpoint) {return;}
    this.reset();
    if (this.opensItself && this.next) {
      this.open();
      this.host.nativeElement.scrollIntoView?.({ block: 'start' });
    }
  }

  ngOnDestroy(): void { this.reads?.unsubscribe(); }

  open(): void {
    this.opened = true;
    this.readMore();
  }

  readMore(): void {
    if (!this.next || this.reading) {return;}
    this.reading = true;
    this.failed = false;
    this.reads = this.read$(this.next).pipe(
      expand(({ step }, index) => step.before && index + 1 < STEPS_PER_PRESS ? this.read$(step.before) : EMPTY),
    ).subscribe({
      next: ({ step, time }) => {
        if (step.change) {this.changes = [...this.changes, step.change];}
        this.next = step.before;
        this.end = step.end;
        if (step.end === 'created') {this.createdTime = time;}
        this.cdr.markForCheck();
      },
      error: () => this.stop(true),
      complete: () => this.stop(false),
    });
  }

  trackByTxid(_: number, change: OwnerChange): string { return change.txid; }

  private read$(place: Place): Observable<{ step: HistoryStep; time: number | null }> {
    return defer(() => this.electrs.getTransaction$(place.txid)).pipe(
      take(1),
      switchMap(tx => from(import('./owner-history')).pipe(
        map(({ historyStep }) => ({
          step: historyStep(tx, place, this.createdIn), time: tx.status?.block_time || null,
        })),
      )),
    );
  }

  private stop(failed: boolean): void {
    this.reading = false;
    this.failed = failed;
    this.cdr.markForCheck();
  }

  private reset(): void {
    this.reads?.unsubscribe();
    this.next = parsePlace(this.satpoint);
    this.opened = this.reading = this.failed = false;
    this.changes = [];
    this.end = this.createdTime = null;
  }
}
