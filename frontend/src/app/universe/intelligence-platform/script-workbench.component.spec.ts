import { ChangeDetectorRef, provideZonelessChangeDetection } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { renderApplication } from '@angular/platform-server';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { StateService } from '@app/services/state.service';
import { IntelligenceApiService } from './intelligence-api.service';
import { ScriptWorkbenchComponent } from './script-workbench.component';

function setup() {
  const network = new Subject<string>();
  const pending = new Subject<any>();
  const api = { analyzeScript$: vi.fn(() => pending), parseDescriptor$: vi.fn(() => pending), analyzePsbt$: vi.fn(() => pending) };
  const http = { post: vi.fn(() => pending) };
  const component = new ScriptWorkbenchComponent(api as unknown as IntelligenceApiService,
    { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    { networkChanged$: network, env: { ROOT_NETWORK: '' } } as unknown as StateService, http as unknown as HttpClient);
  component.ngOnInit();
  return { component, network, pending, api, http };
}

describe('Workbench result ownership', () => {
  it('clears edited results and ignores an older request after another submission', () => {
    const { component, pending, api } = setup();
    component.scriptInput = '51';
    component.analyzeScript();
    const second = new Subject<any>();
    api.analyzeScript$.mockReturnValue(second);
    component.scriptInput = '52';
    component.analyzeScript();
    pending.next({ asm: 'old' });
    expect(component.scriptResult).toBeNull();
    expect(component.loading).toBe(true);
    second.next({ asm: '2', op_count: 0, is_standard: null });
    expect(component.scriptResult.asm).toBe('2');
    component.invalidateResults();
    expect(component.scriptResult).toBeNull();
    second.next({ asm: 'late' });
    expect(component.scriptResult).toBeNull();
    component.ngOnDestroy();
  });

  it('clears every result on network change, failure, samples and component destruction', () => {
    const { component, pending, network, api } = setup();
    component.psbtInput = 'payload';
    component.inspectPsbt();
    network.next('signet');
    pending.next({ input_count: 99 });
    expect(component.psbtResult).toBeNull();
    expect(component.loading).toBe(false);
    api.analyzePsbt$.mockReturnValue(throwError(() => ({ error: { error: 'Malformed PSBT' } })) as any);
    component.psbtResult = { input_count: 1 };
    component.inspectPsbt();
    expect(component.loadError).toBeTruthy(); expect(component.loadError).not.toContain('Malformed PSBT');
    expect(component.psbtResult).toBeNull();
    component.loadSamplePsbt();
    expect(component.loadError).toBeNull();
    component.ngOnDestroy();
    expect(pending.observed).toBe(false);
  });

  it('submits actual compiler and simulation contracts without inventing results', () => {
    const { component, http, pending } = setup();
    component.scriptInput = '51'; component.witnessInput = '01\n02'; component.simulate();
    expect(http.post).toHaveBeenLastCalledWith('/api/v1/intelligence/workbench/script/simulate', { script_hex: '51', witness: ['01', '02'] });
    expect(component.simulationResult).toBeNull();
    pending.error({ error: { error: 'Script engine unavailable' } });
    expect(component.loadError).toBeTruthy(); expect(component.loadError).not.toContain('Script engine');
    http.post.mockReturnValue(of({ miniscript: 'pk(key)', scope: 'Compile only' }) as any);
    component.policyInput = 'pk(key)'; component.compile();
    expect(http.post).toHaveBeenLastCalledWith('/api/v1/intelligence/workbench/miniscript/compile', { policy: 'pk(key)' });
    expect(component.compileResult.scope).toBe('Compile only');
    component.ngOnDestroy();
  });
});

async function render(tab: string, result: any): Promise<string> {
  return renderApplication(async context => {
    const app = await bootstrapApplication(ScriptWorkbenchComponent, { providers: [
      provideZonelessChangeDetection(), provideRouter([]),
      { provide: IntelligenceApiService, useValue: {} },
      { provide: StateService, useValue: { networkChanged$: new Subject<string>() } },
      { provide: HttpClient, useValue: {} },
    ] }, context);
    const component = app.components[0].instance as ScriptWorkbenchComponent;
    component.activeTab = tab;
    if (tab === 'script') component.scriptResult = result;
    if (tab === 'descriptor' || tab === 'taproot') component.descriptorResult = result;
    if (tab === 'simulate') component.simulationResult = result;
    if (tab === 'transaction') component.transactionResult = result;
    if (tab === 'psbt') component.psbtResult = result;
    app.components[0].changeDetectorRef.detectChanges();
    return app;
  }, { document: '<html><body><app-script-workbench></app-script-workbench></body></html>', url: 'http://localhost/', allowedHosts: ['localhost'] });
}

describe('Workbench box', () => {
  it('picks the tool from what is pasted and sends it once asked', () => {
    const { component, api, http } = setup();
    component.paste('wpkh(0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798)');
    expect(component.activeTab).toBe('descriptor'); expect(api.parseDescriptor$).not.toHaveBeenCalled();
    component.explain(); expect(api.parseDescriptor$).toHaveBeenCalledTimes(1);
    component.paste('0014751e76e8199196d454941c45d1b3a323f1433bd6');
    expect(component.activeTab).toBe('script'); expect(component.descriptorInput).toBe('');
    component.runThis(); expect(component.activeTab).toBe('simulate'); component.paste('935587'); expect(component.activeTab).toBe('simulate');
    expect(http.post).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });
  it('never sends a private key, an address, a payment ID or unknown text', () => {
    const { component, api, http } = setup();
    for (const value of ['KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn', 'wpkh(KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn)', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'ab'.repeat(32), 'hello', '']) {
      component.paste(value); component.explain();
    }
    for (const call of [api.analyzeScript$, api.parseDescriptor$, api.analyzePsbt$, http.post]) { expect(call).not.toHaveBeenCalled(); }
    component.ngOnDestroy();
  });
  it('answers every example with one tap', () => {
    const { component, api, http } = setup();
    for (const example of component.examples) { component.show(example.id); expect(component.isSample).toBe(true); expect(component.loading).toBe(true); }
    expect(api.analyzeScript$).toHaveBeenCalledTimes(1); expect(api.parseDescriptor$).toHaveBeenCalledTimes(2); expect(api.analyzePsbt$).toHaveBeenCalledTimes(1); expect(http.post).toHaveBeenCalledTimes(3);
    component.ngOnDestroy();
  });
});

describe('Workbench rendered contract labels', () => {
  it('renders selected-input failure without whole-transaction claims', async () => {
    const html = await render('transaction', { results: [{ script_valid: false, error: 'signature failed' }], scope: 'Owned historical output context only', whole_transaction_valid: null, spendable_now: null });
    expect(html).toContain('The signature does not fit'); expect(html).toContain('signature failed'); expect(html).toContain('Owned historical output context only'); expect(html).toContain('This does not mean the coin can still be spent');
  });
  it('renders a failed native trace and its execution scope', async () => {
    const html = await render('simulate', { completed: true, script_succeeded: false, error: 'OP_VERIFY failed', scope: 'Standalone execution only', steps: [] });
    expect(html).toContain('It ends in no'); expect(html).toContain('OP_VERIFY failed'); expect(html).toContain('Standalone execution only');
  });

  it('renders actual Taproot leaves and commitment scope', async () => {
    const html = await render('taproot', { is_valid: true, script_type: 'p2tr', derived_samples: [], taproot_trees: [{ branch: 0, index: 0, internal_key: 'internal', output_key: 'output', merkle_root: 'root', scope: 'Commitments only', leaves: [{ depth: 1, miniscript: 'pk(public)', leaf_hash: 'leaf', script_hex: 'script', control_block: 'control', commitment_verified: true }] }] });
    expect(html).toContain('depth 1: verified'); expect(html).toContain('Commitments only'); expect(html).toContain('leaf');
    expect(html).not.toContain('awaiting tree evidence');
  });
  it('renders unknown standardness and the actual opcode count', async () => {
    const html = await render('script', { is_standard: null, op_count: 7, asm: 'OP_CHECKSIG', script_type: 'pubkey', analysis_scope: 'Disassembly only', malleability_warnings: ['No spending transaction evaluated'] });
    expect(html).toContain('Not evaluated'); expect(html).toContain('>7<');
    expect(html).toContain('Disassembly only'); expect(html).toContain('No spending transaction evaluated');
    expect(html).not.toContain('Non-Standard');
    expect(html).toContain('Run it step by step');
  });

  it('renders real descriptor validity and derivation', async () => {
    const html = await render('descriptor', { is_valid: true, script_type: 'p2wpkh', checksum: 'checksum', derived_samples: [{ index: 0, address: 'derived-by-core', script_pub_key: '0014' }] });
    expect(html).not.toContain('Not a valid'); expect(html).toContain('p2wpkh'); expect(html).toContain('One key, SegWit'); expect(html).toContain('derived-by-core');
  });

  it('renders null fees as unknown and structural finalization without chain validation', async () => {
    const html = await render('psbt', { input_count: 2, output_count: 3, total_fee_sats: null, is_complete: true, completion_scope: 'Structural finalization only', warnings: ['Input availability not checked'] });
    expect(html).toContain('>2<'); expect(html).toContain('>3<'); expect(html).toContain('Unknown');
    expect(html).toContain('Signed, not checked with the network'); expect(html).toContain('Structural finalization only');
    expect(html).toContain('Input availability not checked'); expect(html).toMatch(/Checked with the network<\/dt><dd[^>]*>Not evaluated/);
    expect(html).not.toContain('Pending Signatures');
  });
});
