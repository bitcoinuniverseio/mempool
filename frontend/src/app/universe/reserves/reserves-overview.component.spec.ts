import { describe, expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { throwError } from 'rxjs';
import { ReservesOverviewComponent } from './reserves-overview.component';
import { coverOf } from './reserves-look';
import { ReservesProvidersComponent } from './reserves-providers.component';
import type { ReservesApiService } from './reserves.service';

/**
 * The backend answers these reads with a 503 that names the missing
 * attestation ingest. The pages must land in their error state with the
 * shared message, not on a spinner and not on an empty table.
 */
const unavailable = new HttpErrorResponse({ status: 503, error: { stage: 'unavailable-attestation-ingest', error: 'absent' } });
const api = {
  getOverview: () => throwError(() => unavailable),
  getProviders: () => throwError(() => unavailable),
} as unknown as ReservesApiService;
const cd = { markForCheck: () => undefined } as never;

describe('reserves pages on an absent attestation ingest', () => {
  it('shows the unavailable message on the overview instead of a spinner', () => {
    const page = new ReservesOverviewComponent(api, cd);
    page.ngOnInit();
    expect(page.loading).toBe(false);
    expect(page.overview).toBeNull();
    expect(page.error).toBe('Not available right now.');
    expect(page.unpublished).toBe(true);
  });

  it('does not call a lost connection an empty list', () => {
    const page = new ReservesOverviewComponent({ getOverview: () => throwError(() => new HttpErrorResponse({ status: 0 })) } as never, cd);
    page.ngOnInit();
    expect(page.unpublished).toBe(false);
    expect(page.error).toBeTruthy();
  });

  it('calls nobody covered when one amount is missing', () => {
    expect(coverOf(100, null).state).toBe('unknown');
    expect(coverOf(null, 100).state).toBe('unknown');
    expect(coverOf(100, 100).state).toBe('claimed');
    expect(coverOf(100, 100, true).state).toBe('covered');
    expect(coverOf(100, null, true).state).toBe('unknown');
    expect(coverOf(90, 100)).toMatchObject({ state: 'short', held: 90, owed: 100 });
  });

  it('shows the unavailable message on the provider directory instead of an empty list', () => {
    const page = new ReservesProvidersComponent(api, cd);
    page.ngOnInit();
    expect(page.loading).toBe(false);
    expect(page.providers).toEqual([]);
    expect(page.error).toBe('Not available right now.');
  });
});
