/**
 * The digits to show for a BTC amount. An amount that is there never rounds to
 * nothing: 0.00168 at two places would read 0.00, so it gets two real digits.
 */
export function amountDigits(satoshis: number | null | undefined, digitsInfo: string): string {
  const places = /^(\d+)\.(\d+)-(\d+)$/.exec(digitsInfo);
  const btc = Math.abs(Number(satoshis)) / 100_000_000;
  if (!places || !btc || !Number.isFinite(btc) || btc >= 0.5 * 10 ** -Number(places[3])) {
    return digitsInfo;
  }
  return `${places[1]}.${places[2]}-${Math.min(8, Math.ceil(-Math.log10(btc)) + 1)}`;
}
