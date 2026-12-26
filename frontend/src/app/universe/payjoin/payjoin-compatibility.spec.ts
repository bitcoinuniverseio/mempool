import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STOPPED, WALLETS } from './payjoin-compatibility.component';

describe('Payjoin wallets', () => {
  it('never offers a wallet that stopped making Payjoins, or an unsafe one', () => {
    const offered = WALLETS.map(wallet => wallet.name.toLowerCase()).join(' ');
    for (const name of [...STOPPED, 'BTCPay', 'Wasabi', 'JoinMarket']) { expect(offered).not.toContain(name.toLowerCase()); }
  });
  it('gives every wallet something it can do, a secure website and a logo that is there', () => {
    for (const wallet of WALLETS) {
      expect(wallet.pay || wallet.receive).toBe(true);
      expect(wallet.site).toMatch(/^https:\/\/[a-z.]+$/);
      expect(existsSync(resolve(__dirname, '../../../resources/universe/brands', wallet.logo + '.png'))).toBe(true);
    }
  });
});
