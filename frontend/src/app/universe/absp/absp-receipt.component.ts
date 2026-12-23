import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { AbspEvent, AbspReceipt, AbspToken, amount, DBTC, DBTC_LAUNCH, DBTC_LAUNCH_RECEIPT, height, isBookkeeping, isDbtc, receiptTitle, referenceOf, short, Trouble, troubleOf, wordFor } from './absp';
import { AbspApiService } from './absp-api.service';
import { AbspGoComponent } from './absp-go.component';
import { AbspLogoComponent } from './absp-logo.component';

@Component({
  selector: 'app-absp-receipt',
  standalone: true,
  imports: [RouterModule, AbspGoComponent, AbspLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './absp-receipt.component.html',
  styleUrls: ['./absp.scss'],
})
export class AbspReceiptComponent implements OnInit, OnDestroy {
  readonly short = short; readonly height = height; readonly word = wordFor;
  hash = '';
  receipt: AbspReceipt | null = null;
  token: AbspToken | null = null;
  loading = false;
  moreFailed = false;
  trouble: Trouble | null = null;
  private subs = new Subscription();
  private read = new Subscription();

  constructor(private route: ActivatedRoute, private api: AbspApiService, private cd: ChangeDetectorRef, private seo: SeoService) {}

  ngOnInit(): void { this.subs.add(this.route.paramMap.subscribe((params) => { this.hash = (params.get('hash') ?? '').toLowerCase(); this.load(); })); }
  ngOnDestroy(): void { this.read.unsubscribe(); this.subs.unsubscribe(); }

  load(): void {
    this.read.unsubscribe(); this.read = new Subscription();
    this.receipt = null; this.token = null; this.trouble = null; this.moreFailed = false; this.loading = false;
    this.seo.setTitle('ABSP receipt');
    if (referenceOf(this.hash).kind !== 'transaction') { this.trouble = 'mistyped'; this.cd.markForCheck(); return; }
    // The launch is a fixed record, so it needs no read.
    if (this.hash === DBTC_LAUNCH) { this.receipt = DBTC_LAUNCH_RECEIPT; this.token = DBTC; this.cd.markForCheck(); return; }
    this.loading = true;
    this.read.add(this.api.receipt$(this.hash).subscribe({
      next: (receipt) => { this.loading = false; this.receipt = receipt; this.name(receipt.token); this.cd.markForCheck(); },
      error: (error) => { this.loading = false; this.trouble = troubleOf(error); this.cd.markForCheck(); },
    }));
    this.cd.markForCheck();
  }

  more(): void {
    this.loading = true; this.moreFailed = false;
    this.read.add(this.api.receipt$(this.hash, this.receipt.nextCursor).subscribe({
      next: (page) => { this.loading = false; this.receipt = { ...page, events: [...this.receipt.events, ...page.events] }; this.cd.markForCheck(); },
      error: (error) => { this.loading = false; if (troubleOf(error) === 'moved') { this.load(); return; } this.moreFailed = true; this.cd.markForCheck(); },
    }));
  }

  /** Amounts need the token's decimals, so another token's stay hidden until it is read. */
  private name(id: string): void {
    if (isDbtc(id)) { this.token = DBTC; return; }
    this.read.add(this.api.token$(id.split(':').pop()).subscribe({ next: (answer) => { this.token = answer.token; this.cd.markForCheck(); }, error: () => {} }));
  }

  get title(): string { return receiptTitle(this.receipt); }
  get launch(): boolean { return this.receipt.status === 'deployment-record'; }
  /** In the order they happened. */
  get steps(): AbspEvent[] { return this.receipt.events.filter((event) => !isBookkeeping(event)).sort((a, b) => a.logIndex - b.logIndex); }
  units(atomic: string | null, places = 4): string | null { return this.token ? amount(atomic, this.token.decimals, places) : null; }
}
