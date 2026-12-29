export type SignatureFormat = 'bip137' | 'bip322_simple' | 'bip322_full';
export interface SignedMessage { address: string; message: string; signature: string }

/** Published BIP-322 test signature, and a payment from the 2024 halving block. */
export const EXAMPLE_MESSAGE: SignedMessage = {
  address: 'bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l',
  message: 'Hello World',
  signature: 'smpAkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=',
};
export const EXAMPLE_PAYMENT = 'e79134080a83fe3e0e06ed6990c5a9b63b362313341745707a2bff7d788a1375';

/** Tells the kind of signature from its own bytes, so nobody has to pick one. */
export function formatOf(signature: string): SignatureFormat {
  const text = signature.trim();
  if (text.startsWith('ful')) { return 'bip322_full'; }
  if (text.startsWith('smp')) { return 'bip322_simple'; }
  try {
    const bytes = atob(text), first = bytes.charCodeAt(0);
    if (bytes.length === 65 && first >= 27 && first <= 42) { return 'bip137'; }
  } catch { /* The server gives the verdict on anything unreadable. */ }
  return 'bip322_simple';
}

/** Splits a whole signed message, as wallets copy it, into its three parts. */
export function splitSigned(text: string): SignedMessage | null {
  const block = text.replace(/\r\n/g, '\n').match(
    /-----BEGIN BITCOIN SIGNED MESSAGE-----\n([\s\S]*?)\n-----BEGIN (?:BITCOIN )?SIGNATURE-----\n([\s\S]*?)\n-----END (?:BITCOIN )?(?:SIGNATURE|SIGNED MESSAGE)-----/);
  if (block) {
    const lines = block[2].split('\n').map(line => line.trim()).filter(line => line && !/^Version:/i.test(line))
      .map(line => line.replace(/^Address:\s*/i, ''));
    return lines.length >= 2 ? { address: lines[0], message: block[1], signature: lines.slice(1).join('') } : null;
  }
  if (!text.trim().startsWith('{')) { return null; }
  try {
    const value = JSON.parse(text), message = value.message ?? value.msg, signature = value.signature ?? value.sig;
    return [value.address, message, signature].every(part => typeof part === 'string') ? { address: value.address, message, signature } : null;
  } catch { return null; }
}

/** The payment ID inside a pasted ID or link. */
export function paymentIn(text: string): string | null {
  return text.match(/(?:^|[^0-9a-f])([0-9a-f]{64})(?![0-9a-f])/i)?.[1].toLowerCase() ?? null;
}

/** At most 128 squares for a block, with the one that holds this payment. */
export function squaresFor(index: number, total: number): { squares: number[]; lit: number } | null {
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(index) || index < 0 || index >= total) { return null; }
  const count = Math.min(total, 128);
  return { squares: Array.from({ length: count }, (_, i) => i), lit: Math.floor(index * count / total) };
}
