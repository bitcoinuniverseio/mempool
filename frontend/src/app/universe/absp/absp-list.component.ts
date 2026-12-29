import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { AbspToken, DBTC, referenceOf, SAY, short, troubleOf } from './absp';
import { AbspApiService, AbspView } from './absp-api.service';
import { AbspGoComponent } from './absp-go.component';
import { AbspLogoComponent } from './absp-logo.component';

@Component({
  selector: 'app-absp-list',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterModule, AbspGoComponent, AbspLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './absp-list.component.html',
  styleUrls: ['./absp.scss'],
})
export class AbspListComponent implements OnInit, OnDestroy {
  readonly views: ReadonlyArray<{ id: AbspView; name: string }> = [{ id: 'all', name: $localize`:@@mempool.absp.v-out:Out now` }, { id: 'upcoming', name: $localize`:@@mempool.absp.v-coming:Coming` }, { id: 'archived', name: $localize`:@@mempool.absp.v-retired:Retired` }];
  readonly short = short; readonly say = SAY;
  view: AbspView = 'all';
  query = '';
  mistyped = false;
  tokens: AbspToken[] = [DBTC];
  next: string | null = null;
  loading = false;
  failed = false;
  /** The index is not running, so this list may leave tokens out. */
  partial = false;
  /** When this list was last read, if it could not be read now. */
  keptAt: string | null = null;
  private sub?: Subscription;

  constructor(private api: AbspApiService, private cd: ChangeDetectorRef, private router: Router, private seo: SeoService) {}

  ngOnInit(): void { this.seo.setTitle($localize`:@@mempool.absp.seo:ABSP tokens and DBTC`); this.load(); }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  show(view: AbspView): void { this.view = view; this.tokens = view === 'all' ? [DBTC] : []; this.next = null; this.keptAt = null; this.load(); }

  load(cursor: string | null = null): void {
    this.sub?.unsubscribe();
    this.loading = true; this.failed = false;
    this.sub = this.api.tokens$(this.view, cursor).subscribe({
      next: (page) => {
        const known = new Set(cursor ? this.tokens.map((token) => token.id) : []);
        this.tokens = [...(cursor ? this.tokens : []), ...page.tokens.filter((token) => !known.has(token.id))];
        this.next = page.nextCursor; this.partial = page.evidence.state !== 'live'; this.keptAt = (cursor && this.keptAt) || (page.evidence.retained?.readAt ?? null); this.loading = false;
        this.cd.markForCheck();
      },
      error: (error) => {
        // The list changed while it was being read, so it starts over.
        if (cursor && troubleOf(error) === 'moved') { this.load(); return; }
        this.failed = true; this.loading = false; this.cd.markForCheck();
      },
    });
  }

  /** Two contracts may share a symbol, and then the address tells them apart. */
  shared(token: AbspToken): boolean {
    return !!token.address && this.tokens.filter((other) => other.symbol?.toLowerCase() === token.symbol?.toLowerCase()).length > 1;
  }

  open(): void {
    const asked = referenceOf(this.query);
    this.mistyped = asked.kind === 'mistyped';
    if (asked.kind === 'transaction') { void this.router.navigate(['/protocols/absp/tx', asked.value]); }
    else if (asked.kind === 'token' || asked.kind === 'name') { void this.router.navigate(['/protocols/absp', asked.value]); }
  }
}
