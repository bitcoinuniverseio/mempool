// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import {
  RgbValidationService,
  TRUSTED_RGB_RELEASE_DIGESTS,
  isBarePsbtInput,
  verifyPackagedRgbManifest,
} from './rgb-validation.service';
import { RgbStudioComponent } from './rgb-studio.component';

const id = '11'.repeat(32);
const hash = '22'.repeat(32);
const assetsDir = resolve(__dirname, '../../../resources/rgb-engine');

function stubRealPackagedFetch() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const file = String(url).split('/').pop() ?? '';
    const buf = readFileSync(resolve(assetsDir, file));
    return {
      ok: true,
      json: async () => JSON.parse(buf.toString('utf8')),
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  }));
}

async function waitForWorker(): Promise<TestWorker> {
  for (let i = 0; i < 40; i++) {
    if (TestWorker.last) {
      return TestWorker.last;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for RGB worker boot after manifest verification');
}

class TestWorker {
  static last: TestWorker | undefined;
  onmessage: any;
  onerror: any;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    TestWorker.last = this;
  }
  reply(data: any) {
    this.onmessage({ data });
  }
}

afterEach(() => {
  TestWorker.last = undefined;
  vi.unstubAllGlobals();
});

describe('RGB private worker and public anchor transport (OVH-04)', () => {
  it('verifies real packaged manifest/bytes before booting worker, then sends only IDs to anchor API', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubRealPackagedFetch();
    const post = vi.fn(() => of({ witnesses: { [id]: { raw_tx: '00', height: null, timestamp: null } }, unresolved: [], source: { network: 'signet', block_hash: hash } }));
    const service = new RgbValidationService({ post } as any, { network: 'signet', env: { ROOT_NETWORK: 'mainnet' } } as any);
    const seen: any[] = [];
    service.validate('private-consignment').subscribe((v) => seen.push(v));
    const w = await waitForWorker();
    expect(w).toBeDefined();
    w.reply({ status: 'unresolved', anchor_txids: [id] });
    expect(post).toHaveBeenCalledWith('/signet/api/v1/intelligence/rgb/anchors', { txids: [id] });
    expect(JSON.stringify(post.mock.calls)).not.toContain('private-consignment');
    expect(w.postMessage.mock.calls[1][0]).toMatchObject({ consignment: 'private-consignment', witnesses: { [id]: { raw_tx: '00' } } });
    w.reply({ status: 'invalid', reason: 'seal mismatch' });
    expect(seen[0]).toMatchObject({ status: 'invalid' });
    expect(w.terminate).toHaveBeenCalled();
  });

  it('rejects bare PSBT hex and base64 inputs locally without anchor calls', () => {
    vi.stubGlobal('Worker', TestWorker);
    const post = vi.fn();
    const service = new RgbValidationService({ post } as any, { network: 'mainnet', env: { ROOT_NETWORK: 'mainnet' } } as any);
    expect(isBarePsbtInput('70736274ff0100')).toBe(true);
    expect(isBarePsbtInput('cHNidP8BAHECAAAA')).toBe(true);

    let hexResult: any;
    service.validate('70736274ff0100').subscribe((v) => (hexResult = v));
    expect(hexResult.status).toBe('invalid');
    expect(hexResult.reason).toContain('PSBT');

    let b64Result: any;
    service.validate('cHNidP8BAHECAAAA').subscribe((v) => (b64Result = v));
    expect(b64Result.status).toBe('invalid');
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects foreign network evidence and split/branch-replacement anchor checkpoints', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubRealPackagedFetch();
    const service = new RgbValidationService(
      { post: () => of({ witnesses: {}, unresolved: [], source: { network: 'mainnet', block_hash: hash } }) } as any,
      { network: 'signet', env: { ROOT_NETWORK: 'mainnet' } } as any,
    );
    let result: any;
    service.validate('aabb').subscribe((v) => (result = v));
    (await waitForWorker()).reply({ status: 'unresolved', anchor_txids: [id] });
    expect(result.status).toBe('unresolved');
    expect(result.reason).toContain('Not available');

    // Split batch with two conflicting block_hash values (branch replacement / reorg mid-read) must fail closed.
    TestWorker.last = undefined;
    const txids17 = Array.from({ length: 17 }, (_, i) => i.toString(16).padStart(64, 'a'));
    let batchNum = 0;
    const branchService = new RgbValidationService(
      {
        post: () => {
          batchNum += 1;
          return of({
            witnesses: {},
            unresolved: [],
            source: { network: 'signet', block_hash: batchNum === 1 ? '22'.repeat(32) : '33'.repeat(32) },
          });
        },
      } as any,
      { network: 'signet', env: { ROOT_NETWORK: 'mainnet' } } as any,
    );
    let branchResult: any;
    branchService.validate('aabb').subscribe((v) => (branchResult = v));
    (await waitForWorker()).reply({ status: 'unresolved', anchor_txids: txids17 });
    expect(branchResult.status).toBe('unresolved');
  });

  it('verifies packaged manifest and rejects mixed generations and mutated bytes before booting worker', async () => {
    const manifestJson = {
      engine: 'rgb-ops 0.11.1-rc.11',
      wasm_bindgen: '0.2.114',
      max_memory_bytes: 268435456,
      files: {
        ...TRUSTED_RGB_RELEASE_DIGESTS,
        'rgb.worker.js': '00'.repeat(32), // mixed generation digest
      },
    };
    const fakeFetch = vi.fn(async () => ({
      ok: true,
      json: async () => manifestJson,
      arrayBuffer: async () => new TextEncoder().encode('tampered').buffer,
    }));
    const mismatch = await verifyPackagedRgbManifest('https://explorer.bitcoinuniverse.io/', fakeFetch as any);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toContain('rgb.worker.js');
    }

    // Valid manifest but tampered served rgb_engine.js bytes must also fail closed.
    const tamperedBytesFetch = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({
        engine: 'rgb-ops 0.11.1-rc.11',
        wasm_bindgen: '0.2.114',
        max_memory_bytes: 268435456,
        files: { ...TRUSTED_RGB_RELEASE_DIGESTS },
      }),
      arrayBuffer: async () => new TextEncoder().encode(`tampered:${url}`).buffer,
    }));
    const byteFail = await verifyPackagedRgbManifest('https://explorer.bitcoinuniverse.io/', tamperedBytesFetch as any);
    expect(byteFail.ok).toBe(false);
    if (!byteFail.ok) {
      expect(byteFail.reason).toContain('SHA-256');
    }
  });

  it('terminates local work and cancels public reads when unsubscribed', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubRealPackagedFetch();
    const pending = new Subject<any>();
    const service = new RgbValidationService({ post: () => pending } as any, { network: 'signet', env: { ROOT_NETWORK: 'mainnet' } } as any);
    const sub = service.validate('aabb').subscribe();
    const w = await waitForWorker();
    w.reply({ status: 'unresolved', anchor_txids: [id] });
    expect(pending.observed).toBe(true);
    sub.unsubscribe();
    expect(pending.observed).toBe(false);
    expect(w.terminate).toHaveBeenCalled();
  });

  it('clears input-dependent results on edits/network changes and destroy', () => {
    const changes = new Subject<string>();
    const pending = new Subject<any>();
    const state = { network: 'signet', networkChanged$: changes };
    const view = new RgbStudioComponent({ setTitle: () => {} } as any, { validate: () => pending } as any, state as any, { markForCheck: () => {} } as any);
    view.consignmentHex = 'aabb';
    view.validate();
    pending.next({ status: 'valid' });
    expect(view.result?.status).toBe('valid');
    view.consignmentHex = 'ccdd';
    view.invalidate();
    expect(view.result).toBeNull();
    expect(pending.observed).toBe(false);
    view.validate();
    changes.next('testnet');
    expect(view.loading).toBe(false);
    expect(pending.observed).toBe(false);
    view.ngOnDestroy();
    expect(changes.observed).toBe(false);
  });
});
