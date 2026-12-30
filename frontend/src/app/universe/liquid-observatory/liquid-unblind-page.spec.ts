// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { LiquidProofService, inspectLiquidOutput } from './liquid-proof.service';
import { LiquidUnblindWorkspaceComponent, liquidAmount, liquidProblem } from './liquid-unblind-workspace.component';

const DIR = 'src/app/universe/liquid-observatory/liquid-unblind-workspace.component';
const example = readFileSync('src/resources/liquid-proof/example.json', 'utf8');
const LBTC = '6f0279e9ed041c3d710a9f57d0c02928416460c4b722ae3457a11eec381c526d';

describe('Revealing a Liquid amount', () => {
  let module: WebAssembly.Module;
  beforeAll(async () => {
    module = await WebAssembly.compile(readFileSync('src/resources/liquid-proof/universe_liquid_proof.wasm'));
    Object.defineProperty(LiquidUnblindWorkspaceComponent, 'ctorParameters', { configurable: true, value: () => [{ type: SeoService }, { type: LiquidProofService }, { type: StateService }, { type: ChangeDetectorRef }] });
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });
  function open(inspect: (input: any) => Promise<any> = async input => inspectLiquidOutput(await WebAssembly.instantiate(module), input)) {
    TestBed.overrideComponent(LiquidUnblindWorkspaceComponent, { set: { template: readFileSync(DIR + '.html', 'utf8'), templateUrl: undefined, styles: [], styleUrls: [] } });
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SeoService, useValue: { setTitle: vi.fn() } }, { provide: LiquidProofService, useValue: { inspect } },
      { provide: StateService, useValue: { network: '', networkChanged$: new Subject(), env: { ROOT_NETWORK: 'mainnet', BASE_MODULE: 'mempool' } } }] });
    const fixture = TestBed.createComponent(LiquidUnblindWorkspaceComponent); document.body.append(fixture.nativeElement); fixture.detectChanges();
    const button = (text: string) => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(b => b.textContent.trim() === text);
    return { fixture, page: fixture.nativeElement as HTMLElement, button };
  }
  it('runs the example through the real check, says it is a sample, and never calls the token bitcoin', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => JSON.parse(example) })));
    const { fixture, page, button } = open();
    expect(button('Show the amount').disabled).toBe(true);
    await fixture.componentInstance.example(); fixture.detectChanges();
    expect(page.querySelector('.u-sample-badge').textContent).toBe('Sample data');
    expect(page.querySelector('.much').textContent.trim()).toBe('15,000,001');
    expect(page.textContent).toContain('in the smallest unit of this token');
    expect(page.textContent).not.toContain('L-BTC');
    expect(document.activeElement).toBe(page.querySelector('.answer'));
    button('Check another').click(); fixture.detectChanges();
    expect(page.querySelector('.answer')).toBeNull();
    expect(document.activeElement.id).toBe('blindingKeyInput');
    expect(fixture.componentInstance.outputHex).toBe('');
  });
  it('is the same payment that the proof test uses', () => {
    expect(JSON.parse(example)).toEqual(JSON.parse(readFileSync('../tools/liquid-proof/regtest-output-fixture.json', 'utf8')));
  });
  it('turns the reason of the real check into words, and keeps what was pasted except the key', async () => {
    const data = JSON.parse(example), { fixture, page } = open(), c = fixture.componentInstance;
    Object.assign(c, { blindingKey: '2a'.repeat(32), outputHex: data.outputHex, rangeproofHex: data.rangeproofHex, surjectionproofHex: data.surjectionproofHex, inputGenerators: data.inputGenerators.join('\n') });
    await c.unblind(); fixture.detectChanges();
    expect(page.querySelector('[role=alert]').textContent.trim()).toBe('This key does not open this payment.');
    expect(c.outputHex).toBe(data.outputHex); expect(c.blindingKey).toBe(''); expect(page.querySelector('.answer')).toBeNull();
  });
  it('says so when the example cannot be loaded, and lets go of the button', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    const { fixture, page, button } = open(); await fixture.componentInstance.example(); fixture.detectChanges();
    expect(page.querySelector('[role=alert]').textContent.trim()).toBe('The check did not work. Try again.');
    expect(button('See an example').disabled).toBe(false);
  });
  it('drops the sample mark as soon as anything is changed', () => {
    const { fixture } = open(); fixture.componentInstance.sample = true; fixture.componentInstance.edited();
    expect(fixture.componentInstance.sample).toBe(false);
  });
  it('writes L-BTC exactly and leaves unknown tokens in their smallest unit', () => {
    expect(['1', '100000000', '150000010', '2100000000000000', '18446744073709551615'].map(valueSat => liquidAmount({ assetId: LBTC, valueSat }).amount)).toEqual(['0.00000001', '1', '1.5000001', '21,000,000', '184,467,440,737.09551615']);
    expect(liquidAmount({ assetId: '17'.repeat(32), valueSat: '15000001' })).toEqual({ amount: '15,000,001', coin: '' });
  });
  it('has a sentence for every reason the checker can give, and never blames the paste for a broken checker', () => {
    const reasons = Array.from(readFileSync('../tools/liquid-proof/src/lib.rs', 'utf8').split('#[cfg(target_arch')[0].matchAll(/(?:Err\(|ok_or\(|map_err\(\|_\|)"([^"]+)"/g), m => m[1]);
    expect(reasons.length).toBeGreaterThan(12);
    expect(reasons.filter(reason => liquidProblem(reason) === 'The check did not work. Try again.')).toEqual([]);
    for (const own of ['Invalid verifier response.', 'Invalid local verifier.', 'The local Liquid verifier could not be loaded.']) { expect(liquidProblem(own)).toBe('The check did not work. Try again.'); }
    expect(liquidProblem('Invalid key, output, proof size or missing input generators.')).toContain('Paste each part again');
  });
});
