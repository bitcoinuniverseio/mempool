// @vitest-environment jsdom
import 'zone.js';
import { beforeAll, afterEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { StateService } from '@app/services/state.service';
import { Subject, of, throwError } from 'rxjs';
import { provideRouter } from '@angular/router';
import { EXAMPLE_MESSAGE, EXAMPLE_PAYMENT, formatOf, paymentIn, splitSigned, squaresFor } from './signed-message';
import { VerifyProofComponent } from './verify-proof.component';
const txid = '11'.repeat(32), block = '22'.repeat(32);
const valid = { txid, block_hash: block, is_valid: true, is_verified: true, verification_status: 'valid', network: 'signet', source: { network: 'signet' }, block_height: 100, tx_index: 1, proof_hex: '00', confirmations: 2, verification_scope: 'Owned node proof' };
describe('Owned-chain SPV verification UI', () => {
  beforeAll(() => { Object.defineProperty(VerifyProofComponent, 'ctorParameters', { configurable: true, value: () => [{ type: HttpClient }, { type: StateService }, { type: ChangeDetectorRef }] }); TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()); });
  afterEach(() => TestBed.resetTestingModule());
  function render(response: any, status: any = of({ confirmed: true, block_hash: block })) {
    const state = { network: 'signet', env: { ROOT_NETWORK: 'signet' }, networkChanged$: new Subject<string>() }; let posted: any;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StateService, useValue: state }, { provide: HttpClient, useValue: { get: () => status, post: (url: string, body: any) => { posted = { url, body }; return response; } } }] });
    const view = TestBed.createComponent(VerifyProofComponent); view.componentInstance.spvTxid = txid; view.componentInstance.spvBlockHash = block; view.detectChanges();
    return { view, state, posted: () => posted };
  }
  it('shows positive inclusion only for explicit consistent owned-node evidence', () => {
    const { view, posted } = render(of(valid)); view.componentInstance.generateSpv(); view.detectChanges();
    expect(posted().body).toEqual({ txid, block_hash: block, network: 'signet' });
    expect(view.nativeElement.textContent).toContain('In this block');
    expect(view.nativeElement.textContent).not.toContain('Client-Side Verification');
  });
  it.each([{}, { ...valid, txid: '33'.repeat(32) }, { ...valid, source: { network: 'mainnet' } }, { ...valid, is_valid: 'true' }])('rejects malformed or mismatched response %j', result => {
    const { view } = render(of(result)); view.componentInstance.generateSpv(); view.detectChanges();
    expect(view.componentInstance.spvResult).toBeNull(); expect(view.componentInstance.spvError).toContain('inconsistent');
    expect(view.nativeElement.textContent).not.toContain('In this block');
  });
  it('renders invalid proof as invalid and never colors it as verified', () => {
    const { view } = render(of({ network: 'signet', is_valid: false, is_verified: false, error: 'Merkle mismatch', verification_status: 'invalid' }));
    view.componentInstance.generateSpv(); view.detectChanges();
    expect(view.nativeElement.textContent).toContain('Not valid'); expect(view.nativeElement.querySelector('.text-success')).toBeNull();
  });
  it('cancels input, network and destroyed requests and clears old results', () => {
    const response = new Subject<any>(); const { view, state } = render(response);
    view.componentInstance.generateSpv(); expect(response.observed).toBe(true);
    view.componentInstance.invalidateSpv(); expect(response.observed).toBe(false);
    view.componentInstance.generateSpv(); response.next(valid); expect(view.componentInstance.spvResult).not.toBeNull();
    state.network = 'regtest'; state.networkChanged$.next('regtest'); expect(view.componentInstance.spvResult).toBeNull(); expect(response.observed).toBe(false);
    view.componentInstance.generateSpv(); view.destroy(); expect(response.observed).toBe(false);
  });
  it('binds supplied raw proof bytes and rejects a response after an unreported field change', () => {
    const response = new Subject<any>(); const { view, posted } = render(response); view.componentInstance.spvProofHex = '00'; view.componentInstance.verifySpv();
    expect(posted().url).toContain('/verify-spv'); expect(posted().body.proof_hex).toBe('00');
    view.componentInstance.spvProofHex = '11'; response.next(valid); expect(view.componentInstance.spvResult).toBeNull();
  });
  it('sends an empty message for real verification and reports unavailable without a fake success', () => {
    const { view, posted } = render(throwError(() => ({ error: { error: 'Signature verifier unavailable' } })));
    view.componentInstance.mode = 'message'; view.componentInstance.sigAddress = 'address'; view.componentInstance.sigPayload = 'A'.repeat(88); view.componentInstance.sigMessage = '';
    view.componentInstance.verifySig(); view.detectChanges();
    expect(posted().body.message).toBe(''); expect(posted().url).toContain('/verify-signature');
    expect(view.componentInstance.sigResult).toBeNull(); expect(view.nativeElement.textContent).toContain('Not available right now.');
    expect(view.nativeElement.textContent).not.toContain('VALID CRYPTOGRAPHIC SIGNATURE');
  });
  it('finds the block by itself from a pasted link', () => {
    const { view, posted } = render(of(valid)); view.componentInstance.txidTyped(`https://example.test/tx/${txid.toUpperCase()}?mode=details`); view.detectChanges();
    expect(posted().body).toEqual({ txid, block_hash: block, network: 'signet' });
    expect(view.nativeElement.textContent).toContain('In this block');
  });
  it.each([[of({ confirmed: false }), 'Not in a block yet'], [throwError(() => ({ status: 404 })), 'No such payment'], [throwError(() => ({ status: 503 })), 'Could not check it'], [of({}), 'Could not check it']])('never asks for a proof without a block, and says why', (status, text) => {
    const { view, posted } = render(of(valid), status); view.componentInstance.spvTxid = ''; view.componentInstance.txidTyped(txid); view.detectChanges();
    expect(posted()).toBeUndefined(); expect(view.nativeElement.textContent).toContain(text); expect(view.nativeElement.textContent).not.toContain('In this block');
  });
  it('drops the old answer when another payment is typed', () => {
    const { view } = render(of(valid)); view.componentInstance.txidTyped(txid); view.componentInstance.txidTyped('ab'); view.detectChanges();
    expect(view.componentInstance.spvBlockHash).toBe(''); expect(view.nativeElement.textContent).not.toContain('In this block');
  });
  it('splits a whole signed message and picks the format itself', () => {
    const { view, posted } = render(new Subject()); view.componentInstance.mode = 'message';
    view.componentInstance.messageTyped('-----BEGIN BITCOIN SIGNED MESSAGE-----\r\nline one\r\n line two\r\n-----BEGIN SIGNATURE-----\r\n1Address\r\nsmpAAAA\r\n-----END BITCOIN SIGNED MESSAGE-----');
    expect(posted().body).toEqual({ address: '1Address', message: 'line one\n line two', signature: 'smpAAAA', format: 'bip322_simple', network: 'signet' });
    view.componentInstance.messageTyped('line one\n line two'); expect(view.componentInstance.loadingSig).toBe(true);
  });
});
describe('Reading what people paste', () => {
  it('tells signature kinds apart', () => {
    expect(formatOf(btoa(String.fromCharCode(31) + 'x'.repeat(64)))).toBe('bip137');
    expect(formatOf(btoa('\x01\x40' + 'x'.repeat(64)))).toBe('bip322_simple');
    expect(formatOf(EXAMPLE_MESSAGE.signature)).toBe('bip322_simple');
    expect(formatOf('fulAAAA')).toBe('bip322_full');
    expect(formatOf('not base64!')).toBe('bip322_simple');
  });
  it('leaves ordinary text alone', () => {
    for (const text of ['Hello', '{ "address": 1 }', '{broken', '-----BEGIN BITCOIN SIGNED MESSAGE-----\nonly']) expect(splitSigned(text)).toBeNull();
    expect(splitSigned('{"address":"a","msg":"m","sig":"s"}')).toEqual({ address: 'a', message: 'm', signature: 's' });
  });
  it('finds a payment ID only when it is exactly one', () => {
    expect(paymentIn(' ' + EXAMPLE_PAYMENT + ' ')).toBe(EXAMPLE_PAYMENT);
    expect(paymentIn('a'.repeat(65))).toBeNull();
  });
  it('lights the right square', () => {
    expect(squaresFor(0, 1)).toEqual({ squares: [0], lit: 0 });
    expect(squaresFor(5932, 5933)?.lit).toBe(127);
    expect(squaresFor(5, 5)).toBeNull();
  });
});
