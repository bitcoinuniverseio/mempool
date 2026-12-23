// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ɵresolveComponentResources } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter, RouterModule } from '@angular/router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpErrorComponent } from '@app/shared/components/http-error/http-error.component';
import { HttpErrorPipe } from '@app/shared/pipes/http-error-pipe/http-error.pipe';
import { TrackerComponent } from '@components/tracker/tracker.component';
import { TransactionComponent } from './transaction.component';

/** The part of the real page that is shown when a lookup fails. */
const page = readFileSync('src/app/components/transaction/transaction.component.html', 'utf8');
const start = page.indexOf('<ng-template [ngIf]="error && !loadingCachedTx">');
const errorSection = page.slice(start, page.lastIndexOf('</div>'));

/** The same part of the payment tracker page. */
const tracker = readFileSync('src/app/components/tracker/tracker.component.html', 'utf8');
const trackerStart = tracker.indexOf('<div class="bottom-panel" *ngIf="error && !waitingForTransaction">');
const trackerSection = tracker.slice(trackerStart, tracker.indexOf('</app-http-error>', trackerStart)) + '</app-http-error></div>';

@Component({ standalone: false, selector: 'app-failed-lookup', template: errorSection })
class FailedLookupPage {
  txId = 'ab'.repeat(32);
  error: unknown;
  waitingForTransaction = false;
  loadingCachedTx = false;
  isLoadingTx = true;
  websocketService = { startMultiTrackTransaction: vi.fn() };
  seoService = { logSoft404: vi.fn() };
  fail = TransactionComponent.prototype.handleLoadElectrsTransactionError;
}

@Component({ standalone: false, selector: 'app-failed-tracker', template: trackerSection })
class FailedTrackerPage extends FailedLookupPage {
  override fail = TrackerComponent.prototype.handleLoadElectrsTransactionError;
}

function show(status: number, error: unknown, shown = FailedLookupPage): { text: string; page: FailedLookupPage } {
  TestBed.configureTestingModule({
    imports: [CommonModule, RouterModule],
    declarations: [FailedLookupPage, FailedTrackerPage, HttpErrorComponent, HttpErrorPipe],
    providers: [provideRouter([])],
  });
  const fixture = TestBed.createComponent(shown);
  fixture.componentInstance.fail(new HttpErrorResponse({ status, error }));
  fixture.detectChanges();
  fixture.nativeElement.querySelectorAll('[hidden]').forEach((hidden: Element) => hidden.remove());
  return { text: fixture.nativeElement.textContent.replace(/\s+/g, ' ').trim(), page: fixture.componentInstance };
}

describe('a payment looked up while its source cannot be reached', () => {
  beforeAll(async () => {
    expect(start).toBeGreaterThan(-1);
    expect(trackerStart).toBeGreaterThan(-1);
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
    await ɵresolveComponentResources(url => Promise.resolve(url.endsWith('http-error.component.html')
      ? readFileSync('src/app/shared/components/http-error/http-error.component.html', 'utf8') : ''));
  });
  afterEach(() => TestBed.resetTestingModule());

  // Compiles the template on first use, which is slow on a busy runner.
  it.each([
    ['the backend cannot reach Bitcoin Core', 503, { error: 'Transaction is temporarily unavailable' }],
    ['the gateway cannot reach the backend', 502, { error: 'upstream-unavailable' }],
    ['the edge gives up waiting', 504, '<html><title>504 Gateway Time-out</title></html>'],
    ['the browser cannot reach the site', 0, null],
  ])('offers another try and never suggests it is missing when %s', (_case, status, body) => {
    const { text, page: shown } = show(status, body);
    expect(text).toContain('We couldn\'t load this transaction.');
    expect(text).toContain('Try again');
    expect(text).not.toMatch(/not found|can't find|may not exist|waiting for it/i);
    expect(shown.waitingForTransaction).toBe(false);

    TestBed.resetTestingModule();
    const tracked = show(status, body, FailedTrackerPage);
    expect(tracked.text).toContain('Error loading transaction data.');
    expect(tracked.text).toContain('Try again');
    expect(tracked.text).not.toMatch(/not found|can't find|may not exist/i);
    expect(tracked.page.waitingForTransaction).toBe(false);
  }, 30_000);

  it('still says so when the source reports that the transaction does not exist', () => {
    const { text, page: shown } = show(404, { error: 'Transaction not found' });
    expect(text).toContain('Transaction not found.');
    expect(shown.websocketService.startMultiTrackTransaction).toHaveBeenCalledWith(shown.txId);
  }, 30_000);
});
