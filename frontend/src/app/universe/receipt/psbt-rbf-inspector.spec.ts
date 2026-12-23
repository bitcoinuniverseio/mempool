import { describe, it, expect } from 'vitest';
import { OutpointVerdictDocument } from '@app/universe/universe.types';
import { inspectUnsignedPsbtLocally } from './psbt-rbf-inspector';

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function u32le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

function u64le(n: bigint): Uint8Array {
  const out = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    out[i] = Number((n >> BigInt(i * 8)) & 0xffn);
  }
  return out;
}

function buildMinimalPsbtHex(opts: {
  inputTxidByte?: number;
  vout?: number;
  sequence?: number;
  witnessUtxoSats?: bigint | null;
  outputs: Array<{ sats: bigint; script: Uint8Array }>;
}): string {
  const prevHash = new Uint8Array(32).fill(opts.inputTxidByte ?? 0x11);
  const tx = concatBytes([
    u32le(2),
    new Uint8Array([1]), // 1 input
    prevHash,
    u32le(opts.vout ?? 0),
    new Uint8Array([0]), // empty scriptSig
    u32le(opts.sequence ?? 0xfffffffd),
    new Uint8Array([opts.outputs.length]),
    ...opts.outputs.map((o) =>
      concatBytes([u64le(o.sats), new Uint8Array([o.script.length]), o.script]),
    ),
    u32le(0), // locktime
  ]);

  const inputMap: Uint8Array[] = [];
  if (opts.witnessUtxoSats !== undefined && opts.witnessUtxoSats !== null) {
    const spk = new Uint8Array([0x00, 0x14, ...new Uint8Array(20).fill(0x22)]);
    const witnessVal = concatBytes([u64le(opts.witnessUtxoSats), new Uint8Array([spk.length]), spk]);
    inputMap.push(new Uint8Array([1, 0x01, witnessVal.length]), witnessVal);
  }
  inputMap.push(new Uint8Array([0x00])); // end input map

  const outputMaps = opts.outputs.map(() => new Uint8Array([0x00]));

  const psbt = concatBytes([
    new Uint8Array([0x70, 0x73, 0x62, 0x74, 0xff]), // magic
    new Uint8Array([1, 0x00, tx.length]), // global unsigned tx
    tx,
    new Uint8Array([0x00]), // end global map
    ...inputMap,
    ...outputMaps,
  ]);

  return Array.from(psbt, (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('inspectUnsignedPsbtLocally (local BIP-174 & RBF safety inspector)', () => {
  it('verifies a clean unsigned PSBT with complete witness_utxo prevouts', () => {
    const p2wpkh = new Uint8Array([0x00, 0x14, ...new Uint8Array(20).fill(0x33)]);
    const hex = buildMinimalPsbtHex({
      witnessUtxoSats: 50_000n,
      outputs: [{ sats: 49_200n, script: p2wpkh }],
    });
    // Nothing was checked for assets yet, so a sound PSBT is still not called safe.
    const unchecked = inspectUnsignedPsbtLocally(hex);
    expect(unchecked.status).toBe('ASSET_CHECK_INCOMPLETE');
    const clear = new Map(unchecked.inputs.map((input) => [`${input.txid}:${input.vout}`, { verdict: 'SAFE_BTC_SPEND' } as OutpointVerdictDocument]));
    const res = inspectUnsignedPsbtLocally(hex, clear);
    expect(res.status).toBe('SAFE_LOCAL_CHECK');
    expect(res.localOnly).toBe(true);
    expect(res.totalInputSats).toBe('50000');
    expect(res.totalOutputSats).toBe('49200');
    expect(res.impliedFeeSats).toBe('800');
  });

  it('blocks confident comparison when input prevouts are missing', () => {
    const p2wpkh = new Uint8Array([0x00, 0x14, ...new Uint8Array(20).fill(0x33)]);
    const hex = buildMinimalPsbtHex({
      witnessUtxoSats: null,
      outputs: [{ sats: 10_000n, script: p2wpkh }],
    });
    const res = inspectUnsignedPsbtLocally(hex);
    expect(res.status).toBe('BLOCKED_MISSING_PREVOUTS');
    expect(res.missingPrevoutCount).toBe(1);
    expect(res.impliedFeeSats).toBeNull();
    expect(res.findings.some((f) => f.code === 'MISSING_PREVOUT_VALUES')).toBe(true);
  });

  it('flags HOLD_ASSET_AT_RISK when spending a known HOLD_CONFIRMED_ASSET outpoint and warns on Runestone pointers', () => {
    const p2wpkh = new Uint8Array([0x00, 0x14, ...new Uint8Array(20).fill(0x33)]);
    const runestone = new Uint8Array([0x6a, 0x5d, 0x04, 0x00, 0x01, 0x02, 0x03]);
    const hex = buildMinimalPsbtHex({
      inputTxidByte: 0xaa,
      vout: 1,
      witnessUtxoSats: 10_000n,
      outputs: [
        { sats: 0n, script: runestone },
        { sats: 9_000n, script: p2wpkh },
      ],
    });
    const txid = 'aa'.repeat(32);
    const known = new Map<string, OutpointVerdictDocument>([
      [
        `${txid}:1`,
        {
          schemaVersion: 'universe-outpoint-verdict-v1',
          chain: 'bitcoin',
          network: 'mainnet',
          txid,
          vout: 1,
          outpoint: `${txid}:1`,
          generatedAt: '2026-12-19T16:00:00Z',
          verdict: 'HOLD_CONFIRMED_ASSET',
          recommendedAction: 'Hold spend',
          summary: 'Contains Rune',
          negativeCompleteness: false,
          negativeCompletenessScope: 'bitcoin:mainnet',
          valueAtomic: '10000',
          address: 'bc1qtest',
          confirmed: true,
          confirmationsAtomic: '2',
          blockHeightAtomic: '980800',
          blockHash: '0'.repeat(64),
          attachments: [],
          structuralSignals: [],
          unresolvedAuthorities: [],
          checkpoints: [],
        },
      ],
    ]);

    const res = inspectUnsignedPsbtLocally(hex, known);
    expect(res.status).toBe('HOLD_ASSET_AT_RISK');
    expect(res.hasRunestone).toBe(true);
    const codes = res.findings.map((f) => f.code);
    expect(codes).toContain('ASSET_INPUT_AT_RISK');
    expect(codes).toContain('RUNESTONE_POINTER_RISK');
    expect(codes).toContain('SAT_OFFSET_SHIFT_RISK');
  });
});
