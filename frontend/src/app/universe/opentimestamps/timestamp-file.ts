/** The first bytes of every detached .ots proof. */
const MAGIC = '\x00OpenTimestamps\x00\x00Proof\x00\xbf\x89\xe2\xe8\x84\xe8\x92\x94';
const HASHES: Record<number, string> = { 0x08: 'SHA-256', 0x02: 'SHA-1' };

const asText = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) { text += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); }
  return text;
};

export function isProof(bytes: Uint8Array): boolean {
  return asText(bytes.subarray(0, MAGIC.length)) === MAGIC;
}

export function toBase64(bytes: Uint8Array): string { return btoa(asText(bytes)); }

/** The hash the proof was made with, or null when a browser cannot compute it. */
export function hashOfProof(proofBase64: string): string | null {
  try { return HASHES[atob(proofBase64.replace(/\s+/g, '')).charCodeAt(MAGIC.length + 1)] ?? null; } catch { return null; }
}

export async function hashFile(bytes: ArrayBuffer, algorithm: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest(algorithm, bytes)), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The official OpenTimestamps example: a file that says "Hello World!", stamped
 * in 2015. Unmodified from opentimestamps/javascript-opentimestamps (LGPL-3.0),
 * commit c07ba8be0dae4e8721a84f32820abf7b2547a6ce.
 */
export const EXAMPLE = {
  name: 'hello-world.txt',
  digest: '03ba204e50d126e4674c005e04d82e84c21366780af1f43bd54a37816b6ab340',
  proof: 'AE9wZW5UaW1lc3RhbXBzAABQcm9vZgC/ieLohOiSlAEIA7ogTlDRJuRnTABeBNguhMITZngK8fQ71Uo3gWtqs0AD8cgBAQAAAAHkgvnTLsw7ple2nYmAEIV7VEV6kEl5gv9W+XxOxY5vmAEAAABrSDBFAiEAslOt0dHPkIRDOKR1oE/xP8nnvSQrB3Yt6gf1YIst42cCIACyaMqcM0KzdpzdBiiRMXzc74eqwxC2hV6dk4mOu+jsASECDY5NEH0rM5sAUO/dS0oJJFqgVgSPElOWN06moqsHCcb/////AmUz5gUAAAAAGXapFAvwV9QPu6Z0SGJRX1tVojEN5XcviKyghgEAAAAAABl2qRTwBoisAAAAAAgI8SCph/cWxTORPDFMeONdNYhMrJQ/pCysSdKyxp9AA/hfiAgI8SDexVs0h+Hj9yKkm1WneDIVhieF9KOss5KEYBn3HcZKnQgI8SCyyhj0heCAR44CXas9RktBbA4ey2Ypya786MghTQQkMggI8CARsOkGYRlv9LCBPD7aFBurXpFgSDe996DJ3zfbDjoRmAgI8CDDS8GkoQk//RSMAWseZkdCkU6Tnvq+TT01ZRWRSybZ4ggI8CDD5ufDjGn2ryTCvjTrrEglft5h7AohuVNeREMne+MGRggI8SAHmL+GBuAAJOXV1UvwyWD2Kd+52taRV0VbbyZSwOjegQgI8CA/mtptYLqiRABrsKrVFEitL6+51LZIegmZz/JrkfD1NggI8SDHAwGelZqN0/rvdIm7MoukhVdHWOcJHwFGTrZYcsl1yAgI8CDL/v/1E/+EuRXj/tb515lnZjD4Nk6ipsdVf62UpbXXiAgI8SAL4jcJhZkTur1EYLvd+O0hPnyHc6Sx+s4w+Kz98JO3BQgIAAWIlg1z1xkBA/fvFQ==',
} as const;
