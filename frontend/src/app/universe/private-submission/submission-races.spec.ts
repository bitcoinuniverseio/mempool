import { describe, it, expect, vi } from 'vitest';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { Transaction } from 'bitcoinjs-lib';
import { settleSending } from '@app/shared/components/send-outcome/unclear-sends';
import { PrivateSubmissionBroadcastComponent } from './private-submission-broadcast.component';
import { PrivateSubmissionReceiptsComponent } from './private-submission-receipts.component';
import { rawTransactionId, validCapabilities, validProvider } from './submission-validation';
const tx = new Transaction();
tx.addInput(Buffer.alloc(32, 1), 0);
tx.addOutput(Buffer.from([0x51]), 1000);
const capabilities = {
  public_p2p_enabled: true,
  privatebroadcast_tor_enabled: false,
  privatebroadcast_i2p_enabled: false,
  tor_active: false,
  i2p_active: false,
  core_version: '29',
  queue_limit: 10,
  current_queue_count: 0,
};
const record = {
  submission_token: 'token',
  txid: tx.getId(),
  method: 'public_p2p',
  network: 'signet',
  queued_at_utc: '2026-09-15T00:00:00Z',
  status: 'queued',
  retry_count: 0,
  can_abort: true,
};
function make() {
  settleSending('signet', [tx.toHex()]);
  const network$ = new BehaviorSubject('signet'),
    requests: Subject<any>[] = [],
    api: any = {
      network: 'signet',
      network$,
      getCapabilities$: () => of(capabilities),
      submitPrivate$: () => {
        const r = new Subject();
        requests.push(r);
        return r;
      },
      getPrivateSubmission$: () => {
        const r = new Subject();
        requests.push(r);
        return r;
      },
      abortPrivate$: () => of({ success: false, status: 'queued' }),
    };
  const c = new PrivateSubmissionBroadcastComponent(api);
  c.ngOnInit();
  c.rawTxHex = tx.toHex();
  return { c, api, requests, network$ };
}
describe('Private submission exact identity and cancellation', () => {
  it('reads the first Bitcoin payment ever made, which pays bare public keys', () => {
    const first =
      '0100000001c997a5e56e104102fa209c6a852dd90660a20b2d9c352423edce25857fcd3704000000004847304402204e45e16932b8af514961a1d3a1a25fdf3f4f7732e9d624c6c61548ab5fb8cd410220181522ec8eca07de4860a4acdd12909d831cc56cbbac4622082221a8768d1d0901ffffffff0200ca9a3b00000000434104ae1a62fe09c5f51b13905f07f06b99a2f7159b2225f374cd378d71302fa28414e7aab37397f554a7df5f142c21c1b7303b8a0626f1baded5c72a704f7e6cd84cac00286bee0000000043410411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3ac00000000';
    expect(rawTransactionId(first)).toBe('f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16');
    expect(() => rawTransactionId(first.slice(0, -8))).toThrow();
    expect(() => rawTransactionId(first + '00')).toThrow();
  });
  it.each([
    { txid: 'ab'.repeat(32) },
    { network: 'mainnet' },
    { method: 'privatebroadcast_tor' },
    { submission_token: '' },
    { retry_count: NaN },
  ])('rejects foreign or malformed submission response %j', (change) => {
    const { c, requests } = make();
    c.submitPrivate();
    requests[0].next({ ...record, ...change });
    expect(c.broadcastReceipt).toBeNull();
    expect(c.loadError).toContain('not a broadcast record');
    c.ngOnDestroy();
  });
  it('rejects a different refresh token and never ignores failed abort', () => {
    const { c, requests } = make();
    c.submitPrivate();
    requests[0].next(record);
    c.abort();
    expect(c.loadError).toContain('did not confirm');
    c.refreshStatus();
    requests[1].next({ ...record, submission_token: 'other' });
    expect(c.broadcastReceipt).toBeNull();
    c.ngOnDestroy();
  });
  it('cancels pending submit or refresh on edit/network changes', () => {
    const { c, requests, network$ } = make();
    c.submitPrivate();
    c.reset();
    requests[0].next(record);
    expect(c.broadcastReceipt).toBeNull();
    c.submitPrivate();
    expect(requests).toHaveLength(1); // It may have left before the edit.
    const next = new Transaction();
    next.addInput(Buffer.alloc(32, 2), 0);
    next.addOutput(Buffer.from([0x51]), 1000);
    c.reset();
    c.rawTxHex = next.toHex();
    c.submitPrivate();
    requests[1].next({ ...record, txid: next.getId() });
    c.refreshStatus();
    network$.next('testnet');
    requests[2].next({ ...record, status: 'broadcast_completed' });
    expect(c.broadcastReceipt).toBeNull();
    c.ngOnDestroy();
  });
  it('cancels an old receipt result before malformed new JSON and on network changes', () => {
    const pending = new Subject(),
      network$ = new Subject<string>(),
      api: any = { network$, verifyReceipt$: () => pending };
    const c = new PrivateSubmissionReceiptsComponent(api);
    c.ngOnInit();
    c.receiptJson = '{}';
    c.verifyReceipt();
    c.receiptJson = 'bad';
    c.verifyReceipt();
    pending.next({ verified: true, signature_valid: true });
    expect(c.verificationResult).toBeNull();
    expect(c.loadError).toContain('not a receipt');
    network$.next('signet');
    expect(c.loadError).toBeNull();
    c.ngOnDestroy();
  });
  it('rejects truthy capability strings and malformed provider dates/fields', () => {
    expect(validCapabilities({ ...capabilities, tor_active: 'false' })).toBe(
      false
    );
    expect(validProvider({ provider_id: 'p', expires_at: 'invalid' })).toBe(
      false
    );
  });
});
