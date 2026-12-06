import { describe, expect, it, vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { QuantumPqsbComponent } from './quantum-pqsb.component';
import type { PqsbFeedResponse, QuantumApiService } from './quantum.service';

function makeFeed(overrides: Partial<PqsbFeedResponse> = {}): PqsbFeedResponse {
  return {
    schemaVersion: 'universe-explorer-pqsb-segwit-v1',
    rulesRevision: 'pqsb-segwit-v1',
    protocol: {
      name: 'Espresso PQSB-SegWit',
      status: 'experimental',
      scope: 'Bitcoin mainnet P2WSH spends matching documented Espresso PQSB-SegWit layouts',
      researchAttribution: 'Security-level estimates are attributed to Espresso Systems research (commit d021ad90); Universe Explorer independently verifies on-chain script, commitment, pin, and BIP143 ECDSA checks.',
    },
    coverage: {
      network: 'bitcoin-mainnet',
      status: 'complete',
      startHeight: 978243,
      indexedTipHeight: 979040,
      indexedTipHash: '00'.repeat(32),
      observedTipHeight: 979040,
      lagBlocks: 0,
      prunedGap: false,
      gapNote: null,
      lastSyncedAt: '2026-12-07T00:00:00.000Z',
    },
    summary: {
      recognizedSpendInputs: 2,
      recognizedSpendTransactions: 2,
      recognizedInputValueSats: '123456789',
      byLayout: {
        'p2wsh-pins': 1,
        'p2wsh-first': 1,
      },
      latestSpendHeight: 978542,
      latestSpendTime: 1744000000,
    },
    items: [
      {
        spendTxid: 'fa160ab0659890d7d6945f63fd84448b074f1592d476b4fed931254778cd57b4',
        vinIndex: 0,
        blockHeight: 978542,
        blockHash: '00'.repeat(32),
        blockTime: 1744000000,
        fundingTxid: '0f48e4ae9a71dc1848fe33c69057a09d33b640bb22e38e91bcf74565cc14266a',
        fundingVout: 11,
        fundingValueSats: '50000',
        layoutId: 'p2wsh-pins',
        layoutLabel: 'PQSB-SegWit 4-pin P2WSH',
        versionTag: 'v2-pins-4',
        signatureCount: 37,
        parameters: { h: 9, c: 2, t: 3, nPins: 4, tLength: 79, arrangementsLeft: 120 },
        securityEstimate: {
          workBits: 88,
          label: 'Level 88 (Espresso research estimate)',
          attribution: 'Espresso Systems research',
          sourceRef: 'd021ad90',
        },
        verification: {
          status: 'verified',
          rulesRevision: 'pqsb-segwit-v1',
          checksPassed: ['p2wsh-v0-witness-script-sha256', 'bip143-ecdsa-all-signatures'],
        },
      },
    ],
    pagination: {
      limit: 25,
      hasMore: true,
      nextCursor: 'cursor-page-2',
    },
    ...overrides,
  };
}

const cd = { markForCheck: vi.fn() } as never;

describe('QuantumPqsbComponent', () => {
  it('loads the verified feed and formats exact sats/BTC amounts', () => {
    const getPqsbFeed$ = vi.fn().mockReturnValue(of(makeFeed()));
    const api = { getPqsbFeed$ } as unknown as QuantumApiService;

    const comp = new QuantumPqsbComponent(api, cd);
    comp.ngOnInit();

    expect(comp.loading).toBe(false);
    expect(comp.error).toBeNull();
    expect(comp.items).toHaveLength(1);
    expect(comp.nextCursor).toBe('cursor-page-2');
    expect(comp.formatBtcFromSats('123456789')).toBe('1.23456789');
    expect(comp.formatBtcFromSats('50000')).toBe('0.00050000');
    expect(comp.formatSats('123456789')).toBe('123,456,789');
    expect(comp.coverageLabel('complete')).toBe('Complete');
    expect(comp.coverageLabel('syncing')).toBe('Syncing');
  });

  it('switches layout filters and appends cursor pages', () => {
    const page1 = makeFeed();
    const page2 = makeFeed({
      items: [
        {
          ...page1.items[0],
          spendTxid: '9e663c2323a03d2f1aa9580739eeb1b0401c2fd8ee7ba8a5fefe806e8d478448',
          layoutId: 'p2wsh-first',
        },
      ],
      pagination: { limit: 25, hasMore: false, nextCursor: null },
    });
    const getPqsbFeed$ = vi.fn()
      .mockReturnValueOnce(of(page1))
      .mockReturnValueOnce(of(page2))
      .mockReturnValueOnce(of(page2));
    const api = { getPqsbFeed$ } as unknown as QuantumApiService;

    const comp = new QuantumPqsbComponent(api, cd);
    comp.ngOnInit();
    comp.loadMore();

    expect(comp.items).toHaveLength(2);
    expect(comp.nextCursor).toBeNull();
    expect(getPqsbFeed$).toHaveBeenNthCalledWith(2, { limit: 25, layout: undefined, cursor: 'cursor-page-2' });

    comp.selectLayout('p2wsh-first');
    expect(comp.selectedLayout).toBe('p2wsh-first');
    expect(getPqsbFeed$).toHaveBeenNthCalledWith(3, { limit: 25, layout: 'p2wsh-first', cursor: undefined });
  });

  it('surfaces an explicit error state on HTTP 503 instead of showing zero items', () => {
    const unavailable = new HttpErrorResponse({ status: 503, error: { code: 'pqsb_indexer_disabled' } });
    const api = { getPqsbFeed$: () => throwError(() => unavailable) } as unknown as QuantumApiService;

    const comp = new QuantumPqsbComponent(api, cd);
    comp.ngOnInit();

    expect(comp.loading).toBe(false);
    expect(comp.feed).toBeNull();
    expect(comp.error).toBe('The service behind this panel is unavailable.');
  });
});
