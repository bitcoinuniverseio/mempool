// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import {
  RgbValidationService,
  TRUSTED_RGB_RELEASE_DIGESTS,
  buildBoundRgbWorkerSource,
  isBarePsbtInput,
  verifyPackagedRgbManifest,
} from './rgb-validation.service';
import { RgbStudioComponent } from './rgb-studio.component';

const id = '11'.repeat(32);
const hash = '22'.repeat(32);
const assetsDir = resolve(__dirname, '../../../resources/rgb-engine');

const createdBlobs = new Map<string, Blob>();
const revokedUrls: string[] = [];

const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

function stubBlobUrls() {
  createdBlobs.clear();
  revokedUrls.length = 0;
  let seq = 0;
  (URL as any).createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:rgb-verified-${++seq}`;
    createdBlobs.set(url, blob);
    return url;
  });
  (URL as any).revokeObjectURL = vi.fn((url: string) => {
    revokedUrls.push(url);
  });
}

function stubRealPackagedFetch() {
  const fetchSpy = vi.fn(async (url: string) => {
    const file = String(url).split('/').pop() ?? '';
    const buf = readFileSync(resolve(assetsDir, file));
    return {
      ok: true,
      json: async () => JSON.parse(buf.toString('utf8')),
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  });
  vi.stubGlobal('fetch', fetchSpy);
  return fetchSpy;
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
  readonly url: string;
  onmessage: any;
  onerror: any;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(url: string | URL) {
    this.url = String(url);
    TestWorker.last = this;
  }
  reply(data: any) {
    this.onmessage({ data });
  }
}

afterEach(() => {
  TestWorker.last = undefined;
  (URL as any).createObjectURL = origCreateObjectURL;
  (URL as any).revokeObjectURL = origRevokeObjectURL;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RGB private worker, zero-TOCTOU Blob binding, and public anchor transport (Section 19 / OVH-04)', () => {
  it('binds Worker strictly to SHA-256 verified in-memory Blob bytes and sends only IDs to anchor API', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubBlobUrls();
    const fetchSpy = stubRealPackagedFetch();
    const post = vi.fn(() => of({ witnesses: { [id]: { raw_tx: '00', height: null, timestamp: null } }, unresolved: [], source: { network: 'signet', block_hash: hash } }));
    const service = new RgbValidationService({ post } as any, { network: 'signet', env: { ROOT_NETWORK: 'mainnet' } } as any);
    const seen: any[] = [];
    service.validate('private-consignment').subscribe((v) => seen.push(v));
    const w = await waitForWorker();
    expect(w).toBeDefined();
    // Worker must boot from a verified blob: URL, never a second network URL fetch.
    expect(w.url.startsWith('blob:rgb-verified-')).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(4); // manifest + js + wasm + worker ONCE

    // Verify bound Blob source has ZERO importScripts and ZERO secondary fetch of rgb_engine_bg.wasm.
    const blob = createdBlobs.get(w.url)!;
    const blobText = await new Promise<string>((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => res(String(reader.result));
      reader.onerror = () => rej(reader.error);
      reader.readAsText(blob);
    });
    expect(blobText).not.toContain("importScripts('./rgb_engine.js')");
    expect(blobText).not.toContain("wasm_bindgen('./rgb_engine_bg.wasm')");
    expect(blobText).toContain('wasm_bindgen({module_or_path:bytes})');

    // Call 0 delivers verified WASM ArrayBuffer; Call 1 delivers initial consignment check.
    expect(w.postMessage.mock.calls[0][0].__rgbVerifiedWasm).toBeInstanceOf(ArrayBuffer);
    expect(w.postMessage.mock.calls[0][0].__rgbVerifiedWasm.byteLength).toBeGreaterThan(1000);
    expect(w.postMessage.mock.calls[1][0]).toEqual({ consignment: 'private-consignment', network: 'signet', witnesses: {} });

    w.reply({ status: 'unresolved', anchor_txids: [id] });
    expect(post).toHaveBeenCalledWith('/signet/api/v1/intelligence/rgb/anchors', { txids: [id] });
    expect(JSON.stringify(post.mock.calls)).not.toContain('private-consignment');
    expect(w.postMessage.mock.calls[2][0]).toMatchObject({ consignment: 'private-consignment', witnesses: { [id]: { raw_tx: '00' } } });
    w.reply({ status: 'invalid', reason: 'seal mismatch' });
    expect(seen[0]).toMatchObject({ status: 'invalid' });
    expect(w.terminate).toHaveBeenCalled();
    expect(revokedUrls).toContain(w.url);
  });

  it('defeats post-preflight TOCTOU server byte replacement by reusing verified in-memory bytes with zero secondary fetches', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubBlobUrls();
    let poisoned = false;
    const fetchSpy = vi.fn(async (url: string) => {
      if (poisoned) {
        return {
          ok: true,
          json: async () => ({ poisoned: true }),
          arrayBuffer: async () => new TextEncoder().encode('POISONED_SERVER_BYTES').buffer,
        };
      }
      const file = String(url).split('/').pop() ?? '';
      const buf = readFileSync(resolve(assetsDir, file));
      return {
        ok: true,
        json: async () => JSON.parse(buf.toString('utf8')),
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      };
    });
    vi.stubGlobal('fetch', fetchSpy);

    const service = new RgbValidationService({ post: vi.fn() } as any, { network: 'regtest', env: { ROOT_NETWORK: 'mainnet' } } as any);

    // First run completes preflight (4 fetches) and boots from verified Blob bytes.
    const seen1: any[] = [];
    service.validate('consignment-1').subscribe((v) => seen1.push(v));
    const w1 = await waitForWorker();
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    // Immediately replace ALL server files with poisoned bytes after preflight!
    poisoned = true;
    w1.reply({ status: 'valid', contract_id: 'rgb:ok' });
    expect(seen1[0].status).toBe('valid');

    // Second validation MUST NOT re-fetch poisoned server assets and MUST still run verified Blob bytes.
    TestWorker.last = undefined;
    const seen2: any[] = [];
    service.validate('consignment-2').subscribe((v) => seen2.push(v));
    const w2 = await waitForWorker();
    expect(fetchSpy).toHaveBeenCalledTimes(4); // ZERO post-preflight fetches!
    expect(w2.url.startsWith('blob:rgb-verified-')).toBe(true);
    const expectedWasmLen = readFileSync(resolve(assetsDir, 'rgb_engine_bg.wasm')).byteLength;
    expect(w2.postMessage.mock.calls[0][0].__rgbVerifiedWasm.byteLength).toBe(expectedWasmLen);
    w2.reply({ status: 'valid', contract_id: 'rgb:still-verified' });
    expect(seen2[0].status).toBe('valid');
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
    stubBlobUrls();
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

    // buildBoundRgbWorkerSource fails closed if worker hooks are missing.
    expect(() => buildBoundRgbWorkerSource({
      manifest: manifestJson as any,
      glueSource: '',
      workerSource: 'self.onmessage=()=>{};',
      wasmBytes: new Uint8Array([0]),
    })).toThrow();
  });

  it('terminates local work, revokes Blob URL, and cancels public reads when unsubscribed', async () => {
    vi.stubGlobal('Worker', TestWorker);
    stubBlobUrls();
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
    expect(revokedUrls).toContain(w.url);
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
