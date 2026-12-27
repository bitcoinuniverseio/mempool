import { bech32m } from '@scure/base';
import { Point } from '@noble/secp256k1';

/** A mistake the reader can fix. The message is shown as it is. */
export class ScanProblem extends Error {}

const toHex = (value: Uint8Array): string => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');

/** Reads a silent address on this device, so it is never sent anywhere. Also takes a bare spend key. */
export function receiverKeys(text: string, network: string): { spend: string; scan: string | null } {
  const plain = text.trim();
  if (!plain) { throw new ScanProblem($localize`:@@mempool.silent.k-paste:Paste your silent address first.`); }
  if (/^0[23][0-9a-f]{64}$/i.test(plain)) { return { spend: point(plain), scan: null }; }
  let decoded: { prefix: string; words: number[] };
  try { decoded = bech32m.decode(plain as `${string}1${string}`, 1023); }
  catch { throw new ScanProblem($localize`:@@mempool.silent.k-typo:Your address has a typo. Copy it again.`); }
  const { prefix, words } = decoded;
  if (prefix !== 'sp' && prefix !== 'tsp') { throw new ScanProblem($localize`:@@mempool.silent.k-not:This is not a silent address. It should start with sp1.`); }
  if ((prefix === 'sp') !== (network === 'mainnet')) { throw new ScanProblem(prefix === 'sp' ? $localize`:@@mempool.silent.k-real:This address is for real bitcoin, not for this test network.` : $localize`:@@mempool.silent.k-test:This address is for test coins.`); }
  let keys: Uint8Array;
  try { keys = bech32m.fromWords(words.slice(1)); } catch { throw new ScanProblem($localize`:@@mempool.silent.k-typo:Your address has a typo. Copy it again.`); }
  if (words[0] !== 0 || keys.length !== 66) { throw new ScanProblem($localize`:@@mempool.silent.k-kind:This kind of silent address is not supported yet.`); }
  return { scan: point(toHex(keys.slice(0, 33))), spend: point(toHex(keys.slice(33))) };
}

/** Catches a wrong scan key before any block is searched, because a wrong key finds nothing and looks like no payments. */
export function checkScanKey(scanKey: string, scan: string | null): void {
  if (!/^[0-9a-f]{64}$/i.test(scanKey)) { throw new ScanProblem($localize`:@@mempool.silent.k-scan:This is not a scan key. It has 64 letters and numbers.`); }
  let own: string;
  try { own = Point.BASE.multiply(BigInt('0x' + scanKey)).toHex(); }
  catch { throw new ScanProblem($localize`:@@mempool.silent.k-scan2:This is not a scan key. Copy it again.`); }
  if (scan && own !== scan) { throw new ScanProblem($localize`:@@mempool.silent.k-other:This scan key belongs to another address.`); }
}

function point(hex: string): string {
  try { return Point.fromHex(hex).assertValidity().toHex(); } catch { throw new ScanProblem($localize`:@@mempool.silent.k-typo:Your address has a typo. Copy it again.`); }
}
