// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ChangeDetectorRef } from '@angular/core';
import { SeoService } from '@app/services/seo.service';
import { decodePsbtInput, inspectPsbt } from './psbt-inspect';
import { readDerivations, summarizeAmounts } from './psbt-summary';
import { drawPayment, examplePsbt, plainBtc } from './psbt-picture';
import { PsbtWorkbenchComponent } from './psbt-workbench.component';

const draw = (text: string, network = '') => {
  const psbt = inspectPsbt(decodePsbtInput(text));
  return drawPayment(psbt, summarizeAmounts(psbt), readDerivations(psbt), network);
};
const example = examplePsbt();
/** The last input map's end, where a record for input 1 can be added. */
const withInputRecord = (record: string) => {
  const end = example.lastIndexOf('0000' + '2202');
  return example.slice(0, end) + record + example.slice(end);
};

describe('the picture of a payment', () => {
  it('shows who is paid, the change and the fee', () => {
    const p = draw(example);
    expect(p.network).toBe('mainnet');
    expect(p.sources.map(s => s.amount)).toEqual([3_000_000n, 2_000_000n]);
    expect(p.targets.map(t => [t.address, t.change])).toEqual([
      ['bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3', false],
      ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', true],
    ]);
    expect(p.sent).toBe(1_500_000n);
    expect(p.fee).toBe(4_200n);
    expect(p.signed).toBe(0);
    expect(p.warnings).toEqual([]);
  });
  it('uses test addresses when the key path says so, whatever page it is on', () => {
    const path = example.replace('54000080000000800000008001', '54000080010000800000008001');
    expect(path).not.toBe(example);
    expect(draw(path).targets[0].address).toMatch(/^tb1q/);
    expect(draw(example, 'testnet4').targets[0].address).toMatch(/^bc1q/);
  });
  it('warns when a signature would leave the payment open', () => {
    const p = draw(withInputRecord('01030402000000'));
    expect(p.warnings.map(w => w.title)).toEqual(['Input 1 can be changed after signing']);
    expect(p.warnings[0].detail).toBe('Anyone with the signature could send this money anywhere.');
    expect(draw(withInputRecord('01030481000000')).warnings[0].detail).toContain('add more money');
    expect(draw(withInputRecord('01030401000000')).warnings).toEqual([]);
  });
  it('warns about a high fee, an unknown fee and paying out too much', () => {
    const pays = (sats: string) => draw(example.replace('7857350000000000', sats)).warnings.map(w => w.title);
    expect(example).toContain('7857350000000000');
    expect(pays('0000000000000000')).toEqual(['High fee']);
    expect(pays('0000000001000000')).toEqual(['It pays out more than it holds']);
    const bare = '70736274ff0100' + '3c' + '0200000001' + '11'.repeat(32) + '0000000000ffffffff01' + '0'.repeat(16) + '00' + '00000000' + '000000';
    const p = draw(bare);
    expect(p.fee).toBeNull();
    expect(p.warnings.map(w => w.title)).toEqual(['The fee is unknown']);
  });
  it('writes amounts without losing a digit', () => {
    expect([0n, 1n, 1_500_000n, 100_000_000n, 1_000_000_000n].map(plainBtc)).toEqual(['0', '0.00000001', '0.015', '1', '10']);
  });
});

describe('the page', () => {
  const page = () => new PsbtWorkbenchComponent({ setTitle: vi.fn() } as unknown as SeoService, { markForCheck: vi.fn() } as unknown as ChangeDetectorRef);
  it('marks the example as sample data until something else is entered', () => {
    const c = page();
    c.example();
    expect(c.isSample).toBe(true);
    expect(c.picture?.sent).toBe(1_500_000n);
    expect(c.roundTripVerified).toBe(true);
    c.input = 'x'; c.inputChanged();
    expect(c.isSample).toBe(false);
    expect(c.picture).toBeNull();
  });
  it('reads a paste without another press, and still refuses a seed phrase', () => {
    vi.useFakeTimers();
    const c = page();
    c.pasted(); c.input = example; c.inputChanged(); vi.runAllTimers();
    expect(c.picture).not.toBeNull();
    const seed = Array(11).fill('abandon').join(' ') + ' about';
    c.pasted(); c.input = seed; c.inputChanged(); vi.runAllTimers();
    expect(c.input).toBe('');
    expect(c.secretWarning).toBeTruthy();
    vi.useRealTimers();
  });
  it('says plainly when it is not a PSBT, and when one is cut off', () => {
    const c = page();
    for (const text of ['hello world', 'abcdefabcdef', '70']) { c.input = text; c.inspect(); expect(c.error).toBe('This is not a PSBT.'); }
    c.input = example.slice(0, 80); c.inspect();
    expect(c.error).toContain('This file is damaged.');
    expect(c.picture).toBeNull();
  });
  it('shortens long values with a real ellipsis', () => {
    expect(page().shortValue('ab'.repeat(40), 4)).toBe('abab…abab');
  });
});
