import { describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { createHash } from 'node:crypto';
import { Transaction } from 'bitcoinjs-lib';
import { Subject } from 'rxjs';
import { EXAMPLE_HASH, EXAMPLE_PAYMENT } from './vault-example';
import { VaultsSimulateComponent } from './vaults-simulate.component';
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
  it('ships an example payment whose hash is really its own', () => {
    const tx = Transaction.fromHex(EXAMPLE_PAYMENT);
    const sha = (b: Uint8Array) => createHash('sha256').update(b).digest();
    const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
    const out = tx.outs[0]; const value = Buffer.alloc(8); value.writeBigUInt64LE(BigInt(out.value));
    const outputs = Buffer.concat([value, Buffer.from([out.script.length]), out.script]);
    expect(sha(Buffer.concat([u32(tx.version), u32(tx.locktime), u32(1), sha(u32(tx.ins[0].sequence)), u32(1), sha(outputs), u32(0)])).toString('hex')).toBe(EXAMPLE_HASH);
  });
  it('takes a plain hash or the whole script, and tells bad input from a failed service', () => {
    const answer = vi.fn();
    const c = new VaultsSimulateComponent({ simulateCovenant$: answer } as any, cd, { networkChanged$: new Subject() } as any);
    c.plannedHash = ' ' + 'AB'.repeat(32);
    expect([c.covenantScript, c.plannedHash]).toEqual(['20' + 'ab'.repeat(32) + 'b3', 'ab'.repeat(32)]);
    c.plannedHash = '20' + 'cd'.repeat(32) + 'b3';
    expect(c.plannedHash).toBe('cd'.repeat(32));
    answer.mockReturnValueOnce(throwError(() => ({ status: 400 }))).mockReturnValueOnce(throwError(() => ({ status: 503 })));
    c.runSimulation();
    expect(c.errorMessage).toContain('could not read');
    c.runSimulation();
    expect(c.errorMessage).toContain('try again');
  });
});
