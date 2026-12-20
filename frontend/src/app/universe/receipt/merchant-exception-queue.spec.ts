import { describe, expect, it } from 'vitest';
import { TransferReceiptDocument } from '@app/universe/universe.types';
import {
  MAX_LOCAL_QUEUE_CASES,
  buildExceptionCaseFromReceipt,
  cancelExceptionCase,
  exportSanitizedQueueCsv,
  groupExceptionsByDependency,
  parseLocalMerchantCsv,
  sanitizeCsvCell,
  upsertExceptionCase,
} from './merchant-exception-queue';

const TX_A = '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799';
const TX_B = 'a'.repeat(64);

function makeReceipt(txid: string, unresolvedSource = 'ord'): TransferReceiptDocument {
  return {
    schemaVersion: 'universe-transfer-receipt-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    txid,
    generatedAt: '2026-12-20T12:45:00.000Z',
    replayKey: 'rk_1',
    complete: false,
    digest: { algorithm: 'sha256', kind: 'unsigned-evidence-digest', value: 'b'.repeat(64) },
    inclusion: {
      status: 'confirmed',
      confirmed: true,
      blockHeightAtomic: '767430',
      blockHash: '0'.repeat(64),
      blockTime: 1671049920,
      confirmationsAtomic: '213496',
      feeAtomic: '322',
      vsize: 200,
      weight: 800,
      rbfSignaling: false,
    },
    overallSafety: 'UNVERIFIED_LAG_GAP',
    summary: 'Authority lag.',
    inputs: [],
    outputs: [
      {
        schemaVersion: 'universe-outpoint-verdict-v1',
        chain: 'bitcoin',
        network: 'mainnet',
        txid,
        vout: 0,
        outpoint: `${txid}:0`,
        generatedAt: '2026-12-20T12:45:00.000Z',
        verdict: 'UNVERIFIED_LAG_GAP',
        recommendedAction: 'Wait',
        summary: 'Ord stale',
        negativeCompleteness: false,
        negativeCompletenessScope: 'ordinals',
        valueAtomic: '9678',
        address: 'bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg',
        confirmed: true,
        confirmationsAtomic: '213496',
        blockHeightAtomic: '767430',
        blockHash: '0'.repeat(64),
        attachments: [],
        structuralSignals: [],
        unresolvedAuthorities: [],
        checkpoints: [],
      },
    ],
    unresolvedAuthorities: [
      {
        sourceId: unresolvedSource,
        protocol: 'ordinals',
        status: 'stale',
        reason: `${unresolvedSource} is currently stale.`,
        indexedHeightAtomic: '980541',
        chainTipHeightAtomic: '980925',
      },
    ],
    sourceEvidence: [],
  };
}

describe('merchant-exception-queue', () => {
  it('groups unresolved outputs by shared dependency and earliest eligible recheck', () => {
    const c1 = buildExceptionCaseFromReceipt(
      makeReceipt(TX_A, 'ord'),
      {
        expectedNetwork: 'mainnet',
        expectedAddress: 'bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg',
        expectedProtocol: 'ordinals',
        expectedAssetId: `${TX_A}i0`,
        expectedSymbol: '',
        expectedAmountAtomic: '1',
        minConfirmations: 1,
        priorSettledTxid: '',
      },
      0,
      '2026-12-20T12:45:00.000Z',
      60,
    );
    const c2 = buildExceptionCaseFromReceipt(
      makeReceipt(TX_B, 'ord'),
      {
        expectedNetwork: 'mainnet',
        expectedAddress: 'bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg',
        expectedProtocol: 'ordinals',
        expectedAssetId: `${TX_B}i0`,
        expectedSymbol: '',
        expectedAmountAtomic: '1',
        minConfirmations: 1,
        priorSettledTxid: '',
      },
      0,
      '2026-12-20T12:44:00.000Z',
      30,
    );

    let queue = upsertExceptionCase([], c1);
    queue = upsertExceptionCase(queue, c2);
    const groups = groupExceptionsByDependency(queue);
    expect(groups).toHaveLength(1);
    expect(groups[0].caseCount).toBe(2);
    expect(groups[0].authorityId).toBe('ord');
    expect(groups[0].earliestRecheckAt).toBe('2026-12-20T12:44:30.000Z');

    const afterCancel = cancelExceptionCase(queue, c2.caseId);
    expect(groupExceptionsByDependency(afterCancel)[0].caseCount).toBe(1);
  });

  it('parses capped local CSV, deduplicates rows, and sanitizes formula cells on export', () => {
    const csv = [
      'txid,vout,protocol,assetId,amountAtomic,address,minConfirmations',
      `${TX_A},0,runes,=CMD("calc"),1000,bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg,2`,
      `${TX_A},0,runes,=CMD("calc"),1000,bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg,2`,
      'not-a-txid,0,btc,,500,,1',
    ].join('\n');

    const imported = parseLocalMerchantCsv(csv, [], '2026-12-20T12:50:00.000Z', MAX_LOCAL_QUEUE_CASES);
    expect(imported.imported).toHaveLength(1);
    expect(imported.duplicatesSkipped).toBe(1);
    expect(imported.invalidRows).toBe(1);

    const exported = exportSanitizedQueueCsv(imported.imported, true);
    expect(exported).toContain(`"'=CMD(""calc"")"`);
    expect(exported).toContain('[REDACTED_ADDRESS]');
    expect(exported).not.toContain('bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe(`"'@HYPERLINK(""http://evil"")"`);
  });
});
