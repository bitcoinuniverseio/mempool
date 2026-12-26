// @vitest-environment jsdom
import 'zone.js';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, CUSTOM_ELEMENTS_SCHEMA, inject, ɵresolveComponentResources } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { readFileSync } from 'node:fs';
import { BehaviorSubject, NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockTransactionsComponent } from './block-transactions.component';

const html = readFileSync('src/app/components/block/block-transactions.component.html', 'utf8');
const params = new BehaviorSubject<Record<string, string>>({});
const read = vi.fn();

@Component({ standalone: true, imports: [CommonModule], schemas: [CUSTOM_ELEMENTS_SCHEMA], changeDetection: ChangeDetectionStrategy.OnPush, template: html })
class Rendered extends BlockTransactionsComponent {
  constructor() {
    super(
      { env: { ITEMS_PER_PAGE: 10 }, isLiquid: () => false, loadingIndicators$: of({}) } as never,
      { queryParams: params, snapshot: { get queryParams() { return params.value; } }, paramMap: of(null) } as unknown as ActivatedRoute,
      { navigate: vi.fn() } as unknown as Router,
      { getBlockTransactions$: read } as never,
      inject(ChangeDetectorRef),
    );
  }
}

describe('payments of a block, page by page', () => {
  let fixture: ComponentFixture<Rendered>;
  const page = (): HTMLElement => fixture.nativeElement;
  const pagers = (): number[] => [...page().querySelectorAll('ngb-pagination')].map((pager) => (pager as unknown as { page: number }).page);
  const status = (): { state?: { reason: string } } | null => page().querySelector('app-load-status') as never;

  beforeAll(async () => {
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
    await ɵresolveComponentResources((url) => Promise.resolve(url.endsWith('.html') ? html : ''));
  });
  beforeEach(() => { read.mockReset(); params.next({}); });
  afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); });

  function open(): void {
    fixture = TestBed.createComponent(Rendered);
    fixture.componentInstance.block$ = of({ id: 'hash' });
    fixture.componentInstance.txCount = 4569;
    fixture.detectChanges();
  }

  it('shows the same page number above and below the list while page 3 is still loading', () => {
    params.next({ page: '3' });
    read.mockReturnValue(NEVER);
    open();
    expect(pagers()).toEqual([3, 3]);
    expect(read).toHaveBeenCalledWith('hash', 20);
    expect(page().querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('says a page could not be loaded, keeps the page numbers, and recovers on retry', () => {
    read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    open();
    expect(status()?.state?.reason).toBe('unavailable');
    expect(page().querySelector('app-block-tx-summary')).toBeNull();
    expect(pagers()).toEqual([1, 1]);

    const answer = new Subject<unknown[]>();
    read.mockReturnValue(answer);
    page().querySelector('app-load-status')!.dispatchEvent(new Event('retry'));
    fixture.detectChanges();
    expect(status()).toBeNull();
    expect(page().querySelector('[aria-busy="true"]')).not.toBeNull();
    answer.next([{ txid: 'a', vin: [{}], vout: [] }]);
    fixture.detectChanges();
    expect(page().querySelector('app-block-tx-summary')).not.toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not carry a failure over to the next page', () => {
    read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    open();
    read.mockReturnValue(of([{ txid: 'a', vin: [{}], vout: [] }]));
    params.next({ page: '2' });
    fixture.detectChanges();
    expect(status()).toBeNull();
    expect(page().querySelector('app-block-tx-summary')).not.toBeNull();
    expect(pagers()).toEqual([2, 2]);
  });

  it('waits for a slow page, then stops waiting', () => {
    vi.useFakeTimers();
    read.mockReturnValue(NEVER);
    open();
    vi.advanceTimersByTime(35_000);
    fixture.detectChanges();
    expect(status()).toBeNull();
    vi.advanceTimersByTime(11_000);
    fixture.detectChanges();
    expect(status()?.state?.reason).toBe('timeout');
  });

  it.each(['0', '-2', '1.5', 'x'])('reads page "%s" as the first page', (value) => {
    params.next({ page: value });
    read.mockReturnValue(NEVER);
    open();
    expect(read).toHaveBeenCalledWith('hash', 0);
  });

  it('keeps the page number in the address when a block is opened by its height', () => {
    const source = readFileSync('src/app/components/block/block.component.ts', 'utf8');
    expect(source).toMatch(/replaceState\(this\.router\.createUrlTree\(blockLink, \{ queryParams: this\.route\.snapshot\.queryParams \}\)\.toString\(\)\)/);
    expect(source).toContain('updateCanonical(blockPath)');
  });
});
