import { rbfHistoryExpired } from './rbf-history-expiry';

describe('rbfHistoryExpired', () => {
  const now = Date.UTC(2026, 11, 18, 12);
  const at = (hoursAgo: number) => ({ status: { confirmed: true, block_time: now / 1000 - hoursAgo * 3600 } });

  it('skips the RBF read for a transaction mined more than a day ago', () => {
    expect(rbfHistoryExpired(at(27), now)).toBe(true);
    expect(rbfHistoryExpired(at(24 * 365 * 4), now)).toBe(true);
  });

  it('still reads RBF history for recent and unconfirmed transactions', () => {
    expect(rbfHistoryExpired(at(2), now)).toBe(false);
    expect(rbfHistoryExpired(at(25), now)).toBe(false);
    expect(rbfHistoryExpired({ status: { confirmed: false } }, now)).toBe(false);
    expect(rbfHistoryExpired(null, now)).toBe(false);
  });
});
