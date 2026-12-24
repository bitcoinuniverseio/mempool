import { scriptPubKeyToAddress } from '@app/shared/transaction-codec.utils';
import type { PsbtInspection } from './psbt-inspect';
import { Derivation, FeeSummary, formatSats } from './psbt-summary';

/** A fee above this share of everything spent is worth a second look. */
const HIGH_FEE_PERCENT = 5n;

export interface PaymentSource {
  readonly index: number;
  readonly amount: bigint | null;
  readonly signature: 'none' | 'signed' | 'final';
}

export interface PaymentTarget {
  readonly index: number;
  readonly amount: bigint | null;
  readonly address: string | null;
  /** Data stored on the chain, not a payment. */
  readonly data: boolean;
  /** The file itself calls this the sender's own change. That is a claim, not proof. */
  readonly change: boolean;
}

export interface PaymentWarning {
  readonly title: string;
  readonly detail: string;
}

export interface PaymentPicture {
  readonly network: 'mainnet' | 'testnet';
  readonly sources: readonly PaymentSource[];
  readonly targets: readonly PaymentTarget[];
  /** What goes to everyone except the change, or null when an amount is missing. */
  readonly sent: bigint | null;
  readonly fee: bigint | null;
  readonly signed: number;
  readonly warnings: readonly PaymentWarning[];
}

/**
 * A PSBT does not name its network. Wallets write coin type 1 in their key
 * paths for every test network, so that is used before the page's own network:
 * the same script has a different address on each.
 */
function networkOf(derivations: readonly Derivation[], pageNetwork: string): 'mainnet' | 'testnet' {
  const coins = derivations.map(d => /^m\/\d+'\/(\d+)'/.exec(d.path)?.[1]).filter(Boolean);
  if (coins.length) { return coins.includes('1') ? 'testnet' : 'mainnet'; }
  return /test|signet/.test(pageNetwork) && !pageNetwork.startsWith('liquid') ? 'testnet' : 'mainnet';
}

/** What the signature the file asks for would leave open, in plain words. */
function openSignature(value: number): string {
  switch (value) {
    case 0x02: case 0x82: return 'Anyone with the signature could send this money anywhere.';
    case 0x03: case 0x83: return 'Someone could change most of the payment.';
    case 0x81: return 'Someone could add more money to the payment.';
    default: return 'It asks for an unknown kind of signature.';
  }
}

export function drawPayment(
  psbt: PsbtInspection, amounts: FeeSummary, derivations: readonly Derivation[], pageNetwork: string | undefined = '',
): PaymentPicture {
  const network = networkOf(derivations, pageNetwork);
  const change = new Set(derivations.filter(d => d.scope === 'output').map(d => d.index));
  const sources = amounts.inputs.map(({ index, amount }): PaymentSource => ({
    index, amount,
    signature: psbt.finalizedInputs.includes(index) ? 'final' : psbt.signedInputs.includes(index) ? 'signed' : 'none',
  }));
  const targets = amounts.outputs.map(({ index, amount, scriptPubKeyHex }): PaymentTarget => {
    const read = scriptPubKeyHex ? scriptPubKeyToAddress(scriptPubKeyHex, network === 'testnet' ? 'testnet' : '') : null;
    return { index, amount, address: read?.address ?? null, data: read?.type === 'op_return', change: change.has(index) };
  });
  const paid = targets.filter(t => !t.change);
  const sent = paid.some(t => t.amount === null) ? null : paid.reduce((sum, t) => sum + (t.amount ?? 0n), 0n);

  const warnings: PaymentWarning[] = [];
  if (amounts.outputsExceedInputs) {
    warnings.push({ title: 'It pays out more than it holds', detail: 'This file is wrong or incomplete.' });
  } else if (amounts.fee === null) {
    warnings.push({ title: 'The fee is unknown', detail: 'The file leaves out an amount.' });
  } else if (amounts.inputTotal > 0n && amounts.fee * 100n > amounts.inputTotal * HIGH_FEE_PERCENT) {
    warnings.push({ title: 'High fee', detail: `${amounts.fee * 100n / amounts.inputTotal}% of this money goes to the miner.` });
  }
  for (const finding of psbt.sighashFindings.filter(f => f.permissive)) {
    warnings.push({ title: `Input ${finding.inputIndex} can be changed after signing`, detail: openSignature(finding.value) });
  }
  return { network, sources, targets, sent, fee: amounts.fee, signed: sources.filter(s => s.signature !== 'none').length, warnings };
}

/** "0.01500000" reads better as "0.015". Exact digits only, no rounding. */
export function plainBtc(value: bigint): string {
  return formatSats(value).replace(/\.?0+$/, '') || '0';
}

const hex = (...parts: (string | number[])[]): string =>
  parts.map(p => typeof p === 'string' ? p : p.map(b => b.toString(16).padStart(2, '0')).join('')).join('');
const le = (value: bigint, bytes: number): number[] =>
  Array.from({ length: bytes }, (_, i) => Number((value >> BigInt(8 * i)) & 0xffn));

/**
 * A made-up payment to the example addresses of BIP 173. It spends coins that
 * do not exist, so it can never be sent.
 */
export function examplePsbt(): string {
  const shop = hex([0x00, 0x20], '1863143c14c5166804bd19203356da136c985678cd4d27a1b8c6329604903262');
  const own = hex([0x00, 0x14], '751e76e8199196d454941c45d1b3a323f1433bd6');
  const key = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
  const out = (value: bigint, script: string): string => hex(le(value, 8), [script.length / 2], script);
  const input = (byte: number): string => hex(Array(32).fill(byte), [0, 0, 0, 0], [0], [0xfd, 0xff, 0xff, 0xff]);
  const tx = hex([2, 0, 0, 0], [2], input(0x11), input(0x22), [2], out(1_500_000n, shop), out(3_495_800n, own), [0, 0, 0, 0]);
  const record = (type: string, value: string): string => hex([type.length / 2], type, [value.length / 2], value);
  const path = hex('d34db33f', [84, 0, 0, 0x80, 0, 0, 0, 0x80, 0, 0, 0, 0x80, 1, 0, 0, 0, 3, 0, 0, 0]);
  return hex('70736274ff', record('00', tx), '00',
    record('01', out(3_000_000n, own)), '00', record('01', out(2_000_000n, own)), '00',
    '00', record(`02${key}`, path), '00');
}
