import { existsSync } from 'node:fs';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PAYMENT_TOOLS, PaymentConnectivityOverviewComponent } from './payment-connectivity-overview.component';

describe('Payments page', () => {
  it('keeps every tool when the app directory cannot be read', () => {
    const api = { getOverview$: () => throwError(() => ({ status: 503 })) };
    const page = new PaymentConnectivityOverviewComponent(api as any, { markForCheck: vi.fn() } as any);
    expect(() => page.ngOnInit()).not.toThrow();
    expect(page.overview).toBeNull();
    expect(page.error).toBeTruthy();
    expect(page.tools).toBe(PAYMENT_TOOLS);
  });

  it('lists the wallets under the name the server sends them', () => {
    const api = { getOverview$: () => of({ products: [{ product_id: 'alby-hub', name: 'Alby Hub' }] }) };
    const page = new PaymentConnectivityOverviewComponent(api as any, { markForCheck: vi.fn() } as any);
    page.ngOnInit();
    expect(page.overview?.products[0].name).toBe('Alby Hub');
  });

  it('gives every tool one picture that exists', () => {
    for (const tool of PAYMENT_TOOLS) {
      expect(Boolean(tool.logo) !== Boolean(tool.icon), tool.name).toBe(true);
      if (tool.logo) expect(existsSync('src' + tool.logo), tool.logo).toBe(true);
    }
  });

  it('does not offer tools whose source is not connected', () => {
    const paths = PAYMENT_TOOLS.map((tool) => tool.path);
    for (const dead of ['/payments/zaps', '/payments/nwc', '/payments/lnurl']) expect(paths).not.toContain(dead);
  });
});
