// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { Observable, Subject, of } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RgbResult, RgbValidationService } from './rgb-validation.service';
import { RgbStudioComponent } from './rgb-studio.component';

const file = (bytes: Uint8Array | string, size?: number): File => {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return { size: size ?? data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length) } as unknown as File;
};

describe('Checking an RGB transfer', () => {
  beforeAll(() => {
    Object.defineProperty(RgbStudioComponent, 'ctorParameters', { configurable: true, value: () => [{ type: SeoService }, { type: RgbValidationService }, { type: StateService }, { type: ChangeDetectorRef }] });
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
  });
  afterEach(() => TestBed.resetTestingModule());
  function open(answer: Observable<RgbResult>) {
    const validate = vi.fn((_: string) => answer), networkChanged$ = new Subject<string>();
    TestBed.overrideComponent(RgbStudioComponent, { set: { template: readFileSync('src/app/universe/rgb/rgb-studio.component.html', 'utf8'), templateUrl: undefined, styles: [], styleUrls: [] } });
    TestBed.configureTestingModule({ providers: [{ provide: SeoService, useValue: { setTitle: vi.fn() } }, { provide: RgbValidationService, useValue: { validate } }, { provide: StateService, useValue: { network: '', networkChanged$ } }] });
    const fixture = TestBed.createComponent(RgbStudioComponent); document.body.append(fixture.nativeElement); fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement, choose = async (f: File) => { await fixture.componentInstance.importFile({ target: { files: [f], value: 'x' } } as any); fixture.changeDetectorRef.markForCheck(); fixture.detectChanges(); };
    return { fixture, page, choose, validate, networkChanged$ };
  }
  it('checks a chosen file at once, as text or as bytes', async () => {
    const a = open(of({ status: 'valid', contract_id: 'rgb:abc', engine: 'e' } as RgbResult));
    await a.choose(file(new Uint8Array([0, 171, 255]))); expect(a.validate).toHaveBeenLastCalledWith('00abff');
    await a.choose(file('-----BEGIN RGB CONSIGNMENT-----\nabc')); expect(a.validate).toHaveBeenLastCalledWith('-----BEGIN RGB CONSIGNMENT-----\nabc');
    expect(a.page.querySelector('h2').textContent).toBe('The history is right');
    expect(a.page.textContent).toContain('does not tell you who made the token or who owns it now');
    expect(document.activeElement).toBe(a.page.querySelector('.answer'));
  });
  it.each([['invalid', 'Do not accept this file'], ['unresolved', 'We cannot tell'], ['malformed', 'We cannot read this file'], ['warnings', 'The history is right, with a warning']] as const)('answers %s in words and never as right', async (status, title) => {
    const a = open(of({ status, reason: 'Not available right now.', engine: 'e' } as RgbResult)); await a.choose(file('aa'));
    expect(a.page.querySelector('h2').textContent).toBe(title);
    expect(a.page.querySelector('.answer').classList.contains('valid')).toBe(false);
    expect(Array.from(a.page.querySelectorAll('button')).some(b => b.textContent === 'Check again')).toBe(status === 'unresolved');
  });
  it('does not send an oversized or empty file to the check', async () => {
    const a = open(of({ status: 'valid' } as RgbResult)); await a.choose(file('aa', 2_000_001));
    expect(a.page.textContent).toContain('This file is over 2 MB.'); await a.choose(file('')); expect(a.page.querySelector('h2').textContent).toBe('We cannot read this file');
    expect(a.validate).not.toHaveBeenCalled();
  });
  it('forgets a check that is still running when the network changes', async () => {
    const answer = new Subject<RgbResult>(), a = open(answer); await a.choose(file('aa'));
    expect(a.page.querySelector('h2').textContent).toBe('Checking…'); a.networkChanged$.next('signet'); answer.next({ status: 'valid' }); a.fixture.detectChanges();
    expect(a.fixture.componentInstance.result).toBeNull(); expect(a.page.querySelector('h2').textContent).toBe('The file you were sent');
  });
  it('goes back to an empty form with the file button in focus', async () => {
    const a = open(of({ status: 'valid' } as RgbResult)); await a.choose(file('aa')); a.fixture.componentInstance.another(); a.fixture.detectChanges();
    expect(a.fixture.componentInstance.consignmentHex).toBe(''); expect(document.activeElement.id).toBe('consignmentFile');
  });
});
