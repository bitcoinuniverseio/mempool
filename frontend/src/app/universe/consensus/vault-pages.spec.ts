import { describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { waitLabel } from './vault-path.component';
import { VaultsDesignerComponent } from './vaults-designer.component';
import { VaultsOverviewComponent } from './vaults-overview.component';

const cd = { markForCheck: vi.fn() } as any;

describe('vault pages', () => {
  it('says the wait in words people use', () => {
    expect([1, 6, 72, 144, 288, 1008].map(waitLabel)).toEqual(['About 10 minutes', 'About 1 hour', 'About 12 hours', 'About 1 day', 'About 2 days', 'About 7 days']);
  });
  it('builds the example, marked as a sample until every part is replaced', () => {
    const c = new VaultsDesignerComponent(cd);
    c.loadDemoKeys();
    c.compileVault();
    expect([c.error, c.compiled, c.isSample]).toEqual([null, true, true]);
    c.hotKey = '02' + 'cc'.repeat(32); c.coldKey = '03' + 'dd'.repeat(32);
    expect(c.isSample).toBe(true);
    c.templateHash = 'cd'.repeat(32);
    expect(c.isSample).toBe(false);
  });
  it('offers the designer only where it can build, and loads again after a failure', () => {
    const get = vi.fn().mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValueOnce(of([{ proposal_target: 'bip-119' }, { proposal_target: 'bip-347' }]));
    const c = new VaultsOverviewComponent({ getVaultTemplates$: get } as any, cd);
    c.ngOnInit();
    expect(c.error).toBeTruthy();
    c.load();
    expect(c.error).toBeNull();
    expect(c.templates.map(c.buildable)).toEqual([true, false]);
  });
});
