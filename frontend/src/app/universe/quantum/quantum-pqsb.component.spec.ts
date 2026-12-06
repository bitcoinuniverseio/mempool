import { describe, expect, it, vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { QuantumPqsbComponent } from './quantum-pqsb.component';
import type { PqsbFeedResponse, QuantumApiService } from './quantum.service';

function makeFeed(overrides: Partial<PqsbFeedResponse> = {}): PqsbFeedResponse {
  return {
    schemaVersion: 'universe-pqsb-segwit-feed-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    rulesRevision: 'pqsb-segwit-v1',
    coverage: {
      status: 'complete',
      startHeight: 978243,
      indexedTipHeight: 979040,
      indexedTipHash: '00'.repeat(32),
      observedTipHeight: 979040,
      observedTipHash: '00'.repeat(32),
      lagBlocks: 0,
      lastSyncedAt: '2026-12-07T00:00:00.000Z',
      reorgCount: 0,
      gapNote: null,
    },
    summary: {
      recognizedSpendInputs: 2,
      recognizedSpendTransactions: 2,
      recognizedInputValueSats: '123456789',
      byLayout: {
        'p2wsh-pins': 1,
        'p2wsh-first': 1,
      },
      unknownSegwitCandidatesExcluded: 1,
    },
    items: [
      {
        eventKey: 'fa160ab0659890d7d6945f63fd84448b074f1592d476b4fed931254778cd57b4:0',
        txid: 'fa160ab0659890d7d6945f63fd84448b074f1592d476b4fed931254778cd57b4',
        vin: 0,
        height: 978542,
        blockHash: '00'.repeat(32),
        blockTime: 1744000000,
        status: 'confirmed',
        funding: {
          txid: '0f48e4ae9a71dc1848fe33c69057a09d33b640bb22e38e91bcf74565cc14266a',
          vout: 11,
          height: 978540,
        },
        inputValueSats: '50000',
        txFeeSats: '4200',
        txVsize: 1650,
        txOutputTotalSats: '45800',
        outcome: 'recognized_spend',
        layout: 'p2wsh-pins',
        layoutTitle: 'PQSB-SegWit 4-pin P2WSH',
        layoutDetail: 'h=9, c=2, t=3, n_pins=4, |T|=79',
        witnessScriptSha256: '11'.repeat(32),
        witnessScriptBytes: 3420,
        witnessItems: 52,
        dLengths: [1, 2, 3],
        checks: {
          p2wshCommitmentVerified: true,
          scriptLayoutVerified: true,
          commitmentsVerified: true,
          pinsVerified: true,
          tLengthsVerified: true,
          bip143SignaturesVerified: true,
          signatureChecksPassed: 37,
          signatureChecksExpected: 37,
          relayStandard: true,
          arrangementsChecked: true,
        },
        attributedEstimate: {
          classicalForgeryLevelBits: 88,
          forgerBoundPerTry: '2^-88',
          source: 'Espresso Systems research (commit d021ad90)',
          sourceUrl: 'https://github.com/EspressoSystems/PQSB/blob/d021ad90/docs/security.md',
          scopeNote: 'Classical forgery estimate attributed to Espresso research; Universe Explorer verifies on-chain script, commitment, pin, and BIP143 ECDSA checks.',
          arrangementsLeft: 120,
          arrangementsCutoff: 100,
        },
        rulesRevision: 'pqsb-segwit-v1',
      },
    ],
    nextCursor: 'cursor-page-2',
    methodology: {
      explorerVerified: 'P2WSH commitment, layout reconstruction, HASH160/RIPEMD160 openings, T lengths, and BIP143 ECDSA signatures.',
      espressoAttribution: 'Security-level estimates are attributed to Espresso Systems research.',
      exclusions: 'Unknown layouts, ordinary P2WSH, and Legacy PQSB are excluded from recognized counts.',
      references: [],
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
    expect(comp.coverageLabel('complete')).toBe('Indexed to tip');
    expect(comp.coverageLabel('syncing')).toBe('Syncing');
  });

  it('switches layout filters and appends cursor pages', () => {
    const page1 = makeFeed();
    const page2 = makeFeed({
      items: [
        {
          ...page1.items[0],
          txid: '9e663c2323a03d2f1aa9580739eeb1b0401c2fd8ee7ba8a5fefe806e8d478448',
          layout: 'p2wsh-first',
        },
      ],
      nextCursor: null,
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
    expect(getPqsbFeed$).toHaveBeenNthCalledWith(2, { limit: 25, layout: null, cursor: 'cursor-page-2' });

    comp.selectLayout('p2wsh-first');
    expect(comp.selectedLayout).toBe('p2wsh-first');
    expect(getPqsbFeed$).toHaveBeenNthCalledWith(3, { limit: 25, layout: 'p2wsh-first', cursor: null });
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
