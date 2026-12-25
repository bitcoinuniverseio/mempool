import { Psbt } from 'bitcoinjs-lib';

const ALL = 0x01, TAPROOT_DEFAULT = 0x00;
/** Taproot: a version 1 output with a 32 byte key. */
const isTaproot = (script: string | null): boolean => /^5120[0-9a-f]{64}$/.test(script ?? '');

/**
 * Whether a receiver asks the sender for a signature that leaves something open.
 *
 * The receiver fills in the PSBT the sender signs. With any type but ALL, the
 * signature does not commit to all inputs and outputs, and the receiver can
 * send the full value of the sender's coins elsewhere afterwards. Released
 * JoinMarket versions sign such a request without a word.
 */
export function asksForOpenSignature(type: number | undefined, script: string | null): boolean {
  return type !== undefined && type !== ALL && !(type === TAPROOT_DEFAULT && isTaproot(script));
}

/** Items of a legacy script that only pushes data. Anything else has no signatures this could read. */
function pushes(script: Buffer): Buffer[] {
  const items: Buffer[] = [];
  for (let at = 0; at < script.length;) {
    const code = script[at++];
    let size = code;
    if (code === 0x4c && at < script.length) { size = script[at++]; }
    else if (code === 0x4d && at + 2 <= script.length) { size = script.readUInt16LE(at); at += 2; }
    else if (code > 0x4b) { continue; }
    items.push(script.subarray(at, at + size)); at += size;
  }
  return items;
}
/** A DER signature with its type byte: 0x30, length, 0x02, and nothing after it but the type. */
const isDer = (item: Buffer): boolean => item.length >= 9 && item.length <= 73 && item[0] === 0x30 && item[1] === item.length - 3 && item[2] === 0x02;

/** Whether a finished input carries a signature of any type but ALL (or Taproot's default). */
export function hasOpenSignature(input: Psbt['data']['inputs'][number], witness: Buffer[], script: string | null): boolean {
  if (isTaproot(script)) {
    const annex = witness.length > 1 && witness[witness.length - 1][0] === 0x50 ? 1 : 0;
    const items = witness.slice(0, witness.length - annex);
    // By key: one signature. By script: the last two items are the script and its control block.
    const signatures = items.length === 1 ? items : items.slice(0, -2);
    return signatures.some(item => item.length === 65 && item[64] !== ALL);
  }
  return [...witness, ...(input.finalScriptSig ? pushes(input.finalScriptSig) : [])].some(item => isDer(item) && item[item.length - 1] !== ALL);
}
