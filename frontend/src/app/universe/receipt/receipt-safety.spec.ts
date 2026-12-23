// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { CommonModule } from '@angular/common';
import { Component, ɵresolveComponentResources } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { convertToParamMap, provideRouter, RouterModule } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { diagnoseWrongDestination, matchExpectedInvoice } from './invoice-matcher';
import { normalizeOutpointVerdict, normalizeTransferReceipt } from './receipt-normalizer';
import { OUTPUT_SAFETY_CHECK_AVAILABLE } from './receipt-safety';
import { TransferReceiptComponent } from './transfer-receipt.component';

const txid = 'ab'.repeat(32);
const clear = { vout: 0, valueAtomic: '1000', address: 'bc1qpaid', verdict: 'SAFE_BTC_SPEND', displaySummary: 'No indexed assets found.' };
const held = { ...clear, verdict: 'HOLD_CONFIRMED_ASSET', attachments: [{ protocol: 'runes', assetId: '1:1', amountAtomic: '5' }] };
const down = [{ sourceId: 'ord', protocol: 'ordinals', status: 'unavailable', reason: 'down' }];
const proven = {
  txid, chain: 'bitcoin', network: 'mainnet', checkedAt: '2026-12-23T17:00:00Z',
  attestation: { evidenceDigestSha256: 'ef'.repeat(32) }, coveredProtocolIds: ['runes'],
  complete: true, unresolvedAuthorities: [], sourceEvidence: [], outputs: [clear],
  inclusion: { confirmed: true, confirmationsAtomic: '5', blockHeightAtomic: '900000', blockHash: 'cd'.repeat(32), tipHeightAtomic: '900004' },
};
const unproven: [string, Record<string, unknown>][] = [
  ['no verdict was sent', { outputs: [{ vout: 0, valueAtomic: '1000' }] }],
  ['no verdict and no list of unanswered sources', { complete: undefined, unresolvedAuthorities: undefined, outputs: [{ vout: 0, valueAtomic: '1000' }] }],
  ['no outputs are listed', { outputs: [] }],
  ['no outputs are listed but the whole claims to be clear', { overallSafety: 'SAFE_BTC_SPEND', outputs: [] }],
  ['the whole claims to be clear while an output is on hold', { overallSafety: 'SAFE_BTC_SPEND', outputs: [clear, { ...held, vout: 1 }] }],
  ['the whole claims to be clear while a source is down', { overallSafety: 'SAFE_BTC_SPEND', complete: false, unresolvedAuthorities: down }],
  ['the answer calls itself complete while a source is down', { unresolvedAuthorities: down }],
  ['the answer does not say it is complete', { complete: undefined }],
  ['the output carries an asset', { outputs: [{ ...held, verdict: 'SAFE_BTC_SPEND' }] }],
  ['the transaction is unconfirmed', { overallSafety: 'SAFE_BTC_SPEND', inclusion: { confirmed: false } }],
  ['the confirmation state is unknown', { inclusion: { confirmationsAtomic: '5' } }],
];
const invoice = { expectedNetwork: 'mainnet', expectedAddress: 'bc1qpaid', expectedProtocol: 'btc', expectedAssetId: '', expectedAmountAtomic: '1000', minConfirmations: 1 };
const diagnosis = { expectedNetwork: 'mainnet', expectedDestination: 'bc1qpaid', expectedProtocol: 'btc' };

describe('what a receipt may call clear', () => {
  it('is nothing at all until the check is switched on', () => {
    expect(OUTPUT_SAFETY_CHECK_AVAILABLE).toBe(false);
    const receipt = normalizeTransferReceipt({ ...proven, overallSafety: 'SAFE_BTC_SPEND', summary: 'All clear.' });
    expect(receipt.overallSafety).toBe('UNVERIFIED_LAG_GAP');
    expect(JSON.stringify(receipt)).not.toMatch(/SAFE_BTC_SPEND|verified_absent|All clear|No indexed assets/);
    const direct = normalizeOutpointVerdict({ ...clear, txid, confirmed: true, unresolvedAuthorities: [], negativeCompleteness: true });
    expect(direct.verdict).toBe('UNVERIFIED_LAG_GAP');
    expect(direct.summary).toMatch(/not available yet/);
  });

  it('still shows and holds an asset that was found', () => {
    const receipt = normalizeTransferReceipt({ ...proven, outputs: [held] });
    expect(receipt.overallSafety).toBe('HOLD_CONFIRMED_ASSET');
    expect(receipt.outputs[0].attachments[0].amountAtomic).toBe('5');
  });

  it('is a fully proven output once the check is on', () => {
    expect(normalizeTransferReceipt(proven, undefined, true).overallSafety).toBe('SAFE_BTC_SPEND');
  });

  it.each(unproven)('is never an output where %s, even once the check is on', (_case, change) => {
    const receipt = normalizeTransferReceipt({ ...proven, ...change }, undefined, true);
    expect(receipt.overallSafety).not.toBe('SAFE_BTC_SPEND');
    if (receipt.outputs.length === 1) {expect(receipt.outputs[0].verdict).not.toBe('SAFE_BTC_SPEND');}
  });

  it.each([
    ['a source is down', { unresolvedAuthorities: down }],
    ['the unanswered sources are not listed', { unresolvedAuthorities: undefined }],
    ['it is unconfirmed', { confirmed: false }],
    ['the empty result is not proven', { negativeCompleteness: undefined }],
    ['it carries an asset', { attachments: held.attachments }],
  ])('is never a single output verdict when %s', (_case, change) => {
    const raw = { ...clear, txid, confirmed: true, unresolvedAuthorities: [], negativeCompleteness: true };
    expect(normalizeOutpointVerdict(raw, undefined, true).verdict).toBe('SAFE_BTC_SPEND');
    expect(normalizeOutpointVerdict({ ...raw, ...change }, undefined, true).verdict).not.toBe('SAFE_BTC_SPEND');
  });
});

describe('the entry for each asset', () => {
  const block = proven.inclusion;
  const source = (heightAtomic: string, blockHash = block.blockHash) =>
    ({ sourceId: 'index-runes', protocol: 'runes', status: 'complete', heightAtomic, blockHash });
  const found = { ...held, attachments: [{ ...held.attachments[0], sourceId: 'index-runes' }] };
  const entry = (change: Record<string, unknown>) =>
    normalizeTransferReceipt({ ...proven, outputs: [found], ...change }).perAssetReceipts?.[0];

  it('is confirmed only by a named source that reached the block', () => {
    expect(entry({ sourceEvidence: [source('900000')] })?.confidenceState).toBe('confirmed');
    expect(entry({ sourceEvidence: [source('900003', '12'.repeat(32))] })?.confidenceState).toBe('confirmed');
  });

  it.each([
    ['no source is named', { sourceEvidence: [] }],
    ['the source is behind the block', { sourceEvidence: [source('899999', '12'.repeat(32))] }],
    ['the source is on another chain at that height', { sourceEvidence: [source('900000', '12'.repeat(32))] }],
    ['the receipt does not say it is complete', { sourceEvidence: [source('900000')], complete: undefined }],
  ])('is not confirmed when %s', (_case, change) => {
    expect(entry(change)?.confidenceState).toBe('provisional');
  });

  it('shows no height or source that nobody reported', () => {
    const unnamed = entry({ sourceEvidence: [], outputs: [held] });
    expect(unnamed).toMatchObject({ indexedHeightAtomic: null, indexedBlockHash: null, authorityId: 'unknown' });
    expect(unnamed?.coverageBounds.endHeightAtomic).toBeNull();
    expect(unnamed?.confidenceReason).toMatch(/not verified/);
  });

  it('claims a proven absence only from a source that reached the block', () => {
    const absent = (sourceEvidence: unknown[]) => normalizeTransferReceipt({ ...proven, sourceEvidence }, undefined, true)
      .perAssetReceipts?.filter((item) => item.confidenceState === 'verified_absent');
    expect(absent([])).toHaveLength(0);
    expect(absent([source('899999')])).toHaveLength(0);
    expect(absent([source('900000')])).toHaveLength(1);
  });
});

describe('the invoice check on an incomplete receipt', () => {
  it('matches a complete one', () => {
    const receipt = normalizeTransferReceipt(proven);
    expect(matchExpectedInvoice(receipt, invoice).status).toBe('MATCHED');
    expect(diagnoseWrongDestination(receipt, diagnosis).status).toBe('MATCHED');
  });

  it.each([
    ['a source covering several protocols is down', { unresolvedAuthorities: [{ sourceId: 'ord', protocols: ['ordinals', 'runes'], status: 'unavailable' }] }],
    ['it does not say it is complete', { complete: undefined }],
    ['it lists no outputs', { outputs: [] }],
  ])('never confirms or rules out a payment when %s', (_case, change) => {
    const receipt = normalizeTransferReceipt({ ...proven, ...change });
    for (const wanted of [{}, { expectedAddress: 'bc1qother' }, { expectedProtocol: 'runes', expectedAssetId: '9:9' }]) {
      const result = matchExpectedInvoice(receipt, { ...invoice, ...wanted });
      expect(result.status).toBe('UNVERIFIED_AUTHORITY');
      expect(result.findings.map((f) => f.code)).not.toContain('ASSET_NOT_FOUND');
      expect(result.findings.map((f) => f.code)).not.toContain('ADDRESS_NOT_FOUND');
    }
    for (const wanted of [{}, { expectedDestination: 'bc1qpaid', expectedProtocol: 'runes', expectedAssetId: '9:9' }]) {
      expect(diagnoseWrongDestination(receipt, { ...diagnosis, ...wanted }).status).toBe('MISSING_AUTHORITY');
    }
  });

  it.each(['', '0', '1.5', '-1', 'lots'])('asks for an amount instead of matching when it is "%s"', (expectedAmountAtomic) => {
    const result = matchExpectedInvoice(normalizeTransferReceipt(proven), { ...invoice, expectedAmountAtomic });
    expect(result.status).toBe('AMOUNT_REQUIRED');
  });

  it('does not match an output whose amount is unknown', () => {
    const receipt = normalizeTransferReceipt({ ...proven, outputs: [{ ...clear, valueAtomic: null }] });
    expect(matchExpectedInvoice(receipt, invoice).status).not.toBe('MATCHED');
  });
});

let answer: () => Observable<unknown>;
let direct: () => Observable<unknown>;
const asked = vi.fn();
@Component({ standalone: true, selector: 'app-receipt-under-test', imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  template: readFileSync('src/app/universe/receipt/transfer-receipt.component.html', 'utf8') })
class ReceiptPage extends TransferReceiptComponent {
  constructor() {
    const params = convertToParamMap({});
    super(
      { paramMap: of(params), queryParamMap: of(params), snapshot: { paramMap: params, queryParamMap: params } } as never,
      { navigate: vi.fn() } as never,
      { getPoolFeePolicies$: () => NEVER, getOutpointVerdict$: () => direct(),
        getTransferReceipt$: (...args: unknown[]) => { asked(...args); return answer(); } } as never,
    );
  }
}

describe('the receipt page', () => {
  beforeAll(async () => {
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
    await ɵresolveComponentResources(url => Promise.resolve(url.endsWith('.html')
      ? readFileSync('src/app/universe/receipt/transfer-receipt.component.html', 'utf8') : ''));
  });
  afterEach(() => { TestBed.resetTestingModule(); asked.mockClear(); });
  function open(raw: unknown, query = txid) {
    answer = () => of(normalizeTransferReceipt(raw));
    direct = () => NEVER;
    TestBed.configureTestingModule({ imports: [ReceiptPage], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ReceiptPage);
    const page = fixture.componentInstance;
    const text = (): string => { fixture.changeDetectorRef.markForCheck(); fixture.detectChanges(); return fixture.nativeElement.textContent.replace(/\s+/g, ' '); };
    text();
    page.queryInput = query;
    page.lookup();
    return { page, text };
  }

  // Compiles the whole template on first use, which is slow on a busy runner.
  it('says the check is not available on every surface, and never that an output is clear', () => {
    const { page, text } = open({ ...proven, overallSafety: 'SAFE_BTC_SPEND' }, `${txid}:0`);
    page.addCurrentToExceptionQueue();
    page.toggleExportPreview();
    page.priorReceiptJsonInput = JSON.stringify({ ...proven, overallSafety: 'SAFE_BTC_SPEND' });
    page.compareAgainstPastedPriorReceipt();
    page.invoiceForm = { ...page.invoiceForm, ...invoice };
    page.runInvoiceMatch();
    const shown = text();
    expect(shown).toContain('Not available yet');
    expect(shown).toMatch(/Does it match my invoice\?\s*Not available yet/);
    expect(shown).not.toContain('It matches');
    expect(shown + page.exportJsonPreview + page.queueCsvPreview).not.toMatch(/CLEAR|SAFE_BTC_SPEND|Verified empty|No indexed assets found/);
    expect(page.hasAssetRiskForRbf()).toBe(true);
  }, 30_000);

  it('keeps a hold when the separate answer for that output is less careful', () => {
    const { page } = open({ ...proven, outputs: [held] }, `${txid}:0`);
    expect(page.focusedVerdict?.verdict).toBe('HOLD_CONFIRMED_ASSET');
    direct = () => of(normalizeOutpointVerdict({ ...clear, txid, confirmed: true, unresolvedAuthorities: [], negativeCompleteness: true }, undefined, true));
    page.lookup();
    expect(page.focusedVerdict?.verdict).toBe('HOLD_CONFIRMED_ASSET');
  }, 30_000);

  it('asks every source again on a recheck', () => {
    const { page } = open({ ...proven, complete: false, unresolvedAuthorities: down });
    page.lookup(true);
    expect(asked.mock.calls).toEqual([[txid, 'bitcoin'], [txid, 'bitcoin']]);
  }, 30_000);

  it('shows missing confirmations and height as not known', () => {
    const { text } = open({ ...proven, inclusion: { confirmed: true } });
    expect(text()).toMatch(/Confirmations\s*Not known\s*Block\s*Not known/);
  }, 30_000);

  it('names every protocol without an answer once, from sources that cover several', () => {
    const { text } = open({ ...proven, complete: false, unresolvedAuthorities: [
      { authorityId: 'ord', protocols: ['ordinals', 'rare_sats', 'runes'], status: 'stale', reason: 'ord is currently stale.' },
      { authorityId: 'ord', protocols: ['ordinals', 'runes', 'rare_sats'], status: 'unavailable', reason: 'Authority lookup returned unavailable.' },
      { authorityId: 'protocol-authority', protocols: [], status: 'unavailable', reason: 'Authority lookup returned unavailable.' },
    ] });
    const shown = text();
    expect(shown).toMatch(/Not checked yet\s*Ordinals\s*Rare Sats\s*Runes\s*Other tokens\s*Some tokens may not show here/);
    expect(shown).not.toMatch(/rare_sats|protocol-authority/);
  }, 30_000);

  it('labels a token as not final until a named source has reached its block', () => {
    const token = { ...held.attachments[0], symbol: 'TEST' };
    const source = (heightAtomic: string) => [{ sourceId: 'runes-index', protocol: 'runes', status: 'ready', heightAtomic, blockHash: heightAtomic === '900000' ? 'cd'.repeat(32) : null }];
    const show = (attachment: object, sourceEvidence: object[]): string => {
      const { text } = open({ ...proven, sourceEvidence, outputs: [{ ...held, attachments: [attachment] }] });
      const shown = text();
      TestBed.resetTestingModule();
      expect(shown).toMatch(/TEST\s*Runes, 5 smallest units/);
      return shown;
    };
    expect(show(token, [])).toContain('Not final yet');
    expect(show({ ...token, sourceId: 'runes-index' }, source('899999'))).toContain('Not final yet');
    expect(show({ ...token, sourceId: 'runes-index' }, source('900000'))).not.toMatch(/Not final yet|Not proven yet/);
  }, 30_000);

  it('does not read a 404 as proof that nothing was sent', () => {
    const { page, text } = open(proven);
    answer = () => throwError(() => ({ status: 404 }));
    page.lookup();
    const shown = text();
    expect(shown).toContain('That does not mean nothing was sent.');
    expect(shown).toContain('Try again');
  }, 30_000);

  it.each([200, 404, 502, 503, 0, null])('keeps a link to the transaction when the receipt answers %s', (status) => {
    const { page, text } = open(proven);
    answer = () => status === 200 ? of(normalizeTransferReceipt(proven)) : status === null ? NEVER : throwError(() => ({ status }));
    page.lookup();
    text();
    expect(document.querySelector(`a[href$="/tx/${txid}"]`)).not.toBeNull();
    page.selectedChain = 'zcash';
    page.lookup();
    text();
    expect(document.querySelector(`a[href$="/zcash/tx/${txid}"]`)).not.toBeNull();
  }, 30_000);
});
