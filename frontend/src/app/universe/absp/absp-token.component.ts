import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { AbspEvent, AbspEvidence, AbspHolder, AbspToken, amount, DBTC, height, isBookkeeping, isDbtc, LAUNCH_RECORD, movesToken, percent, referenceOf, SAY, shareOf, short, Trouble, troubleOf, wordFor } from './absp';
import { AbspApiService, Page } from './absp-api.service';
import { AbspGoComponent } from './absp-go.component';
import { AbspLogoComponent } from './absp-logo.component';

/** A list that is read a page at a time. */
class Pages<T> {
  rows: T[] = []; next: string | null = null; total: number | null = null; loading = false; failed = false;
  private sub?: Subscription;
  constructor(private read: (cursor: string | null) => Observable<Page<T>>, private changed: () => void) {}
  load(cursor: string | null = null): void {
    this.stop(); this.loading = true; this.failed = false;
    this.sub = this.read(cursor).subscribe({
      next: (page) => { this.rows = cursor ? [...this.rows, ...page.rows] : page.rows; this.next = page.nextCursor; this.total = page.total; this.loading = false; this.changed(); },
      error: (error) => { if (cursor && troubleOf(error) === 'moved') { this.load(); return; } this.loading = false; this.failed = true; this.changed(); },
    });
  }
  stop(): void { this.sub?.unsubscribe(); }
}

@Component({
  selector: 'app-absp-token',
  standalone: true,
  imports: [DatePipe, RouterModule, AbspGoComponent, AbspLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './absp-token.component.html',
  styleUrls: ['./absp.scss'],
})
export class AbspTokenComponent implements OnInit, OnDestroy {
  readonly short = short; readonly say = SAY; readonly height = height; readonly word = wordFor; readonly moves = movesToken; readonly percent = percent; readonly amount = amount;
  readonly ring = 2 * Math.PI * 42;
  token: AbspToken | null = null;
  evidence: AbspEvidence | null = null;
  /** Several contracts with the same name, for the reader to choose from. */
  choices: AbspToken[] = [];
  moreChoices = false;
  /** When the choices were last read, if they could not be read now. */
  keptAt: string | null = null;
  loading = false;
  trouble: Trouble | null = null;
  copied = false;
  /** Today's numbers were asked for and did not come. */
  unread = false;
  holders: Pages<AbspHolder> | null = null;
  activity: Pages<AbspEvent> | null = null;
  private asked = '';
  private subs = new Subscription();
  private read?: Subscription;

  constructor(private route: ActivatedRoute, private router: Router, private api: AbspApiService, private cd: ChangeDetectorRef, private seo: SeoService) {}

  ngOnInit(): void { this.subs.add(this.route.paramMap.subscribe((params) => { this.asked = params.get('reference') ?? ''; this.load(); })); }
  ngOnDestroy(): void { this.stop(); this.subs.unsubscribe(); }

  private stop(): void { this.read?.unsubscribe(); this.holders?.stop(); this.activity?.stop(); }

  load(): void {
    this.stop();
    this.token = null; this.evidence = null; this.choices = []; this.moreChoices = false; this.keptAt = null; this.holders = this.activity = null; this.trouble = null; this.copied = false; this.unread = false;
    const asked = referenceOf(this.asked);
    if (asked.kind === 'transaction') { void this.router.navigate(['/protocols/absp/tx', asked.value], { replaceUrl: true }); return; }
    if (asked.kind === 'mistyped' || asked.kind === 'empty') { this.trouble = 'mistyped'; this.loading = false; this.seo.setTitle($localize`:@@mempool.absp.token:ABSP token`); this.cd.markForCheck(); return; }
    // DBTC's launch facts are fixed, so they show at once and stay if the live read fails.
    if (asked.kind === 'token' && isDbtc(asked.value)) { this.show(DBTC, LAUNCH_RECORD); }
    this.loading = true;
    this.seo.setTitle(this.token?.symbol ?? $localize`:@@mempool.absp.token:ABSP token`);
    const fail = (error: unknown): void => { this.loading = false; this.unread = !!this.token; this.trouble = this.token ? null : troubleOf(error); this.cd.markForCheck(); };
    this.read = asked.kind === 'token'
      ? this.api.token$(asked.value).subscribe({ next: (answer) => { this.loading = false; this.show(answer.token, answer.evidence); }, error: fail })
      : this.api.named$(asked.value).subscribe({
        next: (answer) => {
          this.loading = false;
          if (answer.tokens.length === 1 && answer.complete) { this.show(answer.tokens[0], answer.evidence); return; }
          this.choices = answer.tokens; this.moreChoices = !answer.complete; this.keptAt = answer.evidence.retained?.readAt ?? null; this.cd.markForCheck();
        }, error: fail,
      });
    this.cd.markForCheck();
  }

  private show(token: AbspToken, evidence: AbspEvidence): void {
    this.token = token; this.evidence = evidence;
    this.seo.setTitle(token.symbol ?? token.name);
    if (this.live && token.address) {
      const address = token.address, changed = (): void => this.cd.markForCheck();
      this.holders = new Pages((cursor) => this.api.holders$(address, cursor), changed); this.holders.load();
      this.activity = new Pages((cursor) => this.api.activity$(address, cursor), changed); this.activity.load();
    }
    this.cd.markForCheck();
  }

  get live(): boolean { return this.evidence?.state === 'live'; }
  get dbtc(): boolean { return isDbtc(this.token?.address); }
  /** What part of the first supply has been burned, when it is known. */
  get burned(): number | null { return shareOf(this.token.supply.burnedAtomic, this.token.supply.genesisAtomic); }
  /** Everything a reader may look for that nobody can answer yet, said once. */
  get unknown(): string | null {
    const t = this.token, names = [t.supply.currentAtomic === null && $localize`:@@mempool.absp.n-left:left today`, t.supply.burnedAtomic === null && $localize`:@@mempool.absp.n-burned:burned`, t.holders === null && $localize`:@@mempool.absp.n-holders:holders`, t.market === null && $localize`:@@mempool.absp.n-price:price`].filter(Boolean).join(', ');
    return names ? names.charAt(0).toUpperCase() + names.slice(1) : null;
  }
  get events(): AbspEvent[] { return (this.activity?.rows ?? []).filter((event) => !isBookkeeping(event)); }

  units(atomic: string | null): string | null { return amount(atomic, this.token.decimals); }
  exact(atomic: string | null): string | null { return amount(atomic, this.token.decimals, 78); }
  holding(holder: AbspHolder): number | null { return shareOf(holder.balanceAtomic, this.token.supply.currentAtomic); }

  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.token.address); this.copied = true; } catch { this.copied = false; }
    this.cd.markForCheck();
  }
}
