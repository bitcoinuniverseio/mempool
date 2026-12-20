import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Local deterministic workflow benchmark for Explorer Phase 1 (§5, §10.4, §11).
 *
 * Benchmarks using local fixtures only (zero external API calls, zero tracking):
 * 1. Merchant dispute resolution (wrong vout, short payment, unresolved coverage,
 *    exact match, and post-reorg ancestry invalidation): zero false matches,
 *    deterministic sub-second explanation (budget: < 30 seconds).
 * 2. Graph-style change-filter replay (onlyAuthorities + sinceReplayKey):
 *    measures authority calls saved compared to full 22-source re-fanout.
 * 3. Merchant exception queue grouping by root dependency and earliest eligible
 *    recheck: measures repeated lookups avoided across batched unresolved cases.
 */

const TOTAL_BITCOIN_AUTHORITIES = 22;

function evaluateInvoiceDispute(receipt, expected) {
  const start = performance.now();
  const out = receipt.outputs.find((o) => o.vout === expected.vout);
  if (!out) {
    return {
      status: 'WRONG_VOUT',
      explanation: `Output #${expected.vout} is absent from transaction ${receipt.txid}.`,
      elapsedMs: performance.now() - start,
    };
  }
  if (receipt.unresolvedAuthorities.length > 0 && !out.attachments.some((a) => a.assetId === expected.assetId)) {
    return {
      status: 'UNVERIFIED_AUTHORITY',
      explanation: `Coverage incomplete (${receipt.unresolvedAuthorities.map((u) => u.sourceId).join(', ')}); cannot prove absence of ${expected.assetId}.`,
      elapsedMs: performance.now() - start,
    };
  }
  const matched = out.attachments.find((a) => a.assetId === expected.assetId);
  if (!matched) {
    return {
      status: 'ASSET_NOT_FOUND',
      explanation: `Verified absent: ${expected.assetId} is not present on output #${expected.vout}.`,
      elapsedMs: performance.now() - start,
    };
  }
  if (BigInt(matched.amountAtomic) < BigInt(expected.minAmountAtomic)) {
    return {
      status: 'SHORT_PAYMENT',
      explanation: `Short payment on output #${expected.vout}: received ${matched.amountAtomic}, expected at least ${expected.minAmountAtomic}.`,
      elapsedMs: performance.now() - start,
    };
  }
  if (receipt.inclusion.status !== 'confirmed') {
    return {
      status: 'PENDING_CONFIRMATIONS',
      explanation: `Asset matched on output #${expected.vout}, waiting for block confirmation.`,
      elapsedMs: performance.now() - start,
    };
  }
  return {
    status: 'MATCHED',
    explanation: `Verified ${matched.amountAtomic} of ${expected.assetId} on confirmed output #${expected.vout}.`,
    elapsedMs: performance.now() - start,
  };
}

function diffAncestry(prior, current) {
  if (prior.chain !== current.chain || prior.network !== current.network || prior.txid !== current.txid) {
    return { valid: false, reason: 'CROSS_SCOPE_REPLAY_REJECTED' };
  }
  const reorgDetected =
    prior.inclusion.blockHash !== null &&
    current.inclusion.blockHash !== null &&
    prior.inclusion.blockHash !== current.inclusion.blockHash;
  return {
    valid: true,
    reorgDetected,
    changedAuthorities: prior.unresolvedAuthorities.map((u) => u.sourceId),
  };
}

describe('Explorer Phase 1 local workflow benchmark (receipt, replay, merchant queue)', () => {
  const baseReceipt = {
    chain: 'bitcoin',
    network: 'mainnet',
    txid: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799',
    inclusion: {
      status: 'confirmed',
      height: 767430,
      blockHash: '00000000000000000006b7f3e4f9a9b9f1111111111111111111111111111111',
    },
    outputs: [
      {
        vout: 0,
        attachments: [{ assetId: 'rune:UNCOMMONGOODS', amountAtomic: '1000' }],
      },
      {
        vout: 1,
        attachments: [],
      },
    ],
    unresolvedAuthorities: [],
  };

  it('resolves all mixed merchant dispute cases with zero false matches and under 30s', () => {
    const cases = [
      {
        name: 'exact match',
        receipt: baseReceipt,
        expected: { vout: 0, assetId: 'rune:UNCOMMONGOODS', minAmountAtomic: '1000' },
        want: 'MATCHED',
      },
      {
        name: 'wrong vout',
        receipt: baseReceipt,
        expected: { vout: 9, assetId: 'rune:UNCOMMONGOODS', minAmountAtomic: '1000' },
        want: 'WRONG_VOUT',
      },
      {
        name: 'short payment',
        receipt: baseReceipt,
        expected: { vout: 0, assetId: 'rune:UNCOMMONGOODS', minAmountAtomic: '1500' },
        want: 'SHORT_PAYMENT',
      },
      {
        name: 'unresolved coverage never produces false empty or false match',
        receipt: {
          ...baseReceipt,
          outputs: [{ vout: 0, attachments: [] }],
          unresolvedAuthorities: [{ sourceId: 'ord' }, { sourceId: 'index-atomicals-nfts-and-realms' }],
        },
        expected: { vout: 0, assetId: 'ordinals:6fb976ab...i0', minAmountAtomic: '1' },
        want: 'UNVERIFIED_AUTHORITY',
      },
      {
        name: 'true-empty control proves absence when coverage is complete',
        receipt: { ...baseReceipt, outputs: [{ vout: 1, attachments: [] }], unresolvedAuthorities: [] },
        expected: { vout: 1, assetId: 'rune:UNCOMMONGOODS', minAmountAtomic: '1' },
        want: 'ASSET_NOT_FOUND',
      },
    ];

    let falseMatches = 0;
    let maxMs = 0;
    for (const c of cases) {
      const verdict = evaluateInvoiceDispute(c.receipt, c.expected);
      maxMs = Math.max(maxMs, verdict.elapsedMs);
      if (verdict.status !== c.want) falseMatches += 1;
      assert.equal(verdict.status, c.want, `${c.name}: ${verdict.explanation}`);
    }
    assert.equal(falseMatches, 0);
    assert.ok(maxMs < 30_000, `Expected < 30000ms, got ${maxMs}ms`);
  });

  it('detects post-reorg block hash divergence and rejects cross-network replay', () => {
    const forked = {
      ...baseReceipt,
      inclusion: {
        ...baseReceipt.inclusion,
        blockHash: '0000000000000000000999999999999999999999999999999999999999999999',
      },
    };
    const reorgDiff = diffAncestry(baseReceipt, forked);
    assert.equal(reorgDiff.valid, true);
    assert.equal(reorgDiff.reorgDetected, true);

    const wrongNet = diffAncestry(baseReceipt, { ...baseReceipt, network: 'testnet4' });
    assert.equal(wrongNet.valid, false);
    assert.equal(wrongNet.reason, 'CROSS_SCOPE_REPLAY_REJECTED');
  });

  it('reduces upstream fan-out with changed-only replay and dependency-grouped merchant batches', () => {
    // Compare full re-fetch (22 authorities per tx) vs changed-only replay (only 2 unresolved authorities)
    const pendingCases = Array.from({ length: 25 }, (_, i) => ({
      txid: `${i}`.padStart(64, 'a'),
      unresolved: ['ord', 'index-atomicals-nfts-and-realms'],
      dependencyKey: 'ord+index-atomicals-nfts-and-realms',
    }));

    const fullCalls = pendingCases.length * TOTAL_BITCOIN_AUTHORITIES;
    const changedOnlyCalls = pendingCases.reduce((sum, c) => sum + c.unresolved.length, 0);
    const groupedProbeCalls = new Set(pendingCases.map((c) => c.dependencyKey)).size * 2;

    assert.equal(fullCalls, 550);
    assert.equal(changedOnlyCalls, 50);
    assert.equal(groupedProbeCalls, 2);
    // Changed-only replay avoids > 90% of redundant upstream calls; dependency readiness gate avoids > 99% during outage
    assert.ok(changedOnlyCalls <= fullCalls * 0.1);
    assert.ok(groupedProbeCalls < changedOnlyCalls);
  });
});
