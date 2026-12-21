import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subscription, forkJoin } from 'rxjs';
import { StateService } from '@app/services/state.service';

export interface RgbResult {
  status: 'valid' | 'invalid' | 'unresolved' | 'malformed' | 'warnings';
  reason?: string;
  engine?: string;
  contract_id?: string;
  schema_id?: string;
  anchor_txids?: string[];
  transition_bundles?: number;
  source?: any;
  validation?: any;
}

export interface RgbEngineManifest {
  engine: string;
  wasm_bindgen: string;
  max_memory_bytes: number;
  files: Record<'rgb_engine.js' | 'rgb_engine_bg.wasm' | 'rgb.worker.js', string>;
}

export interface VerifiedRgbAssetBundle {
  readonly manifest: RgbEngineManifest;
  readonly glueSource: string;
  readonly workerSource: string;
  readonly wasmBytes: Uint8Array;
}

/**
 * Trusted release SHA-256 digests of the packaged RGB engine artifacts
 * (matched to `frontend/src/resources/rgb-engine/engine-manifest.json`).
 * Any byte mutation or mixed-generation deploy fails closed before validation.
 */
export const TRUSTED_RGB_RELEASE_DIGESTS: Readonly<Record<'rgb_engine.js' | 'rgb_engine_bg.wasm' | 'rgb.worker.js', string>> = {
  'rgb_engine.js': '9f1f1907fb8a7179a7b8e4f11bdbcc4875482e4ab5ccf738b82661605cbf083b',
  'rgb_engine_bg.wasm': 'e581fac21292f78dae6e67d5040b426222e50b0615511a88c1ad3b033be58c23',
  'rgb.worker.js': '557af7914c8dd3e1b0028aa0b37c275c2a05a29a6e56755df1566b57f414aed8',
};

const WORKER_IMPORT_STMT = "importScripts('./rgb_engine.js');";
const WORKER_READY_STMT = "const ready=wasm_bindgen('./rgb_engine_bg.wasm');";

const BARE_PSBT_HEX_RE = /^70736274ff/i;
const BARE_PSBT_B64_RE = /^cHNidP8/;

export function isBarePsbtInput(input: string): boolean {
  const trimmed = (input ?? '').trim();
  return BARE_PSBT_HEX_RE.test(trimmed) || BARE_PSBT_B64_RE.test(trimmed);
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Composes a self-contained Worker script directly from SHA-256 verified bytes
 * of `rgb_engine.js` and `rgb.worker.js`, binding WASM instantiation to the
 * verified in-memory `ArrayBuffer` passed via bootstrap `postMessage`.
 *
 * Eliminates TOCTOU byte replacement completely: the executing Worker performs
 * ZERO `importScripts()` and ZERO `fetch()` calls after preflight verification,
 * and operates cleanly under strict `script-src 'self' 'wasm-unsafe-eval'`,
 * `connect-src 'self'`, and `worker-src 'self' blob:` CSP.
 */
export function buildBoundRgbWorkerSource(bundle: VerifiedRgbAssetBundle): string {
  if (!bundle.workerSource.includes(WORKER_IMPORT_STMT) || !bundle.workerSource.includes(WORKER_READY_STMT)) {
    throw new Error('Verified RGB worker source is missing expected bootstrap hooks.');
  }
  const boundBody = bundle.workerSource
    .replace(WORKER_IMPORT_STMT, '')
    .replace(
      WORKER_READY_STMT,
      'let __resolveVerifiedWasm;const ready=new Promise(r=>{__resolveVerifiedWasm=r;}).then(bytes=>wasm_bindgen({module_or_path:bytes}));',
    );
  return [
    '/* Bound directly to SHA-256 verified RGB engine bytes; zero secondary network fetches. */',
    bundle.glueSource,
    boundBody,
    'const __verifiedRgbOnMessage=self.onmessage;',
    'let __verifiedWasmBound=false;',
    'self.onmessage=event=>{',
    '  if(!__verifiedWasmBound&&event&&event.data&&event.data.__rgbVerifiedWasm instanceof ArrayBuffer){',
    '    __verifiedWasmBound=true;',
    '    __resolveVerifiedWasm(event.data.__rgbVerifiedWasm);',
    '    return;',
    '  }',
    '  return __verifiedRgbOnMessage(event);',
    '};',
  ].join('\n');
}

export async function verifyPackagedRgbManifest(
  baseUri: string,
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
): Promise<{ ok: true; manifest: RgbEngineManifest; bundle: VerifiedRgbAssetBundle } | { ok: false; reason: string }> {
  if (typeof fetchImpl !== 'function' || !globalThis.crypto?.subtle) {
    return { ok: false, reason: 'Browser cannot verify RGB engine artifact digests.' };
  }
  try {
    const manifestUrl = new URL('resources/rgb-engine/engine-manifest.json', baseUri).toString();
    const manifestResp = await fetchImpl(manifestUrl, { cache: 'no-store' });
    if (!manifestResp || !manifestResp.ok) {
      return { ok: false, reason: 'RGB engine manifest could not be loaded.' };
    }
    const manifest = (await manifestResp.json()) as RgbEngineManifest;
    const files = ['rgb_engine.js', 'rgb_engine_bg.wasm', 'rgb.worker.js'] as const;
    // First validate every declared digest in the manifest against the trusted release
    // so mixed-generation manifests fail closed before downloading assets.
    for (const name of files) {
      const expectedRelease = TRUSTED_RGB_RELEASE_DIGESTS[name];
      const declared = manifest?.files?.[name];
      if (declared !== expectedRelease) {
        return {
          ok: false,
          reason: `RGB engine manifest mismatch for ${name}; mixed artifact generation rejected.`,
        };
      }
    }
    // Then fetch ONCE and verify actual served bytes of all three packaged files via SHA-256.
    const verifiedBuffers: Partial<Record<(typeof files)[number], ArrayBuffer>> = {};
    for (const name of files) {
      const expectedRelease = TRUSTED_RGB_RELEASE_DIGESTS[name];
      const assetUrl = new URL(`resources/rgb-engine/${name}`, baseUri).toString();
      const assetResp = await fetchImpl(assetUrl, { cache: 'no-store' });
      if (!assetResp || !assetResp.ok) {
        return { ok: false, reason: `RGB engine asset ${name} could not be fetched.` };
      }
      const rawBuffer = await assetResp.arrayBuffer();
      const actualDigest = await sha256Hex(rawBuffer);
      if (actualDigest !== expectedRelease) {
        return {
          ok: false,
          reason: `RGB engine asset ${name} failed SHA-256 integrity verification; modified bytes rejected.`,
        };
      }
      verifiedBuffers[name] = rawBuffer;
    }

    const decoder = new TextDecoder('utf-8');
    const bundle: VerifiedRgbAssetBundle = {
      manifest,
      glueSource: decoder.decode(verifiedBuffers['rgb_engine.js']!),
      workerSource: decoder.decode(verifiedBuffers['rgb.worker.js']!),
      wasmBytes: new Uint8Array(verifiedBuffers['rgb_engine_bg.wasm']!.slice(0)),
    };
    // Ensure the verified worker source binds cleanly before caching.
    buildBoundRgbWorkerSource(bundle);
    return { ok: true, manifest, bundle };
  } catch {
    return { ok: false, reason: 'RGB engine integrity verification failed.' };
  }
}

@Injectable({ providedIn: 'root' })
export class RgbValidationService {
  private readonly verifiedBundles = new Map<string, VerifiedRgbAssetBundle>();

  constructor(private http: HttpClient, private state: StateService) {}

  validate(consignment: string): Observable<RgbResult> {
    return new Observable((observer) => {
      const trimmed = (consignment ?? '').trim();
      if (isBarePsbtInput(trimmed)) {
        observer.next({
          status: 'invalid',
          reason: 'A bare PSBT or public inclusion never proves an RGB transfer; supply the private RGB consignment.',
        });
        observer.complete();
        return;
      }

      const network = this.state.network || this.state.env.ROOT_NETWORK;
      let worker: Worker | undefined;
      let workerBlobUrl: string | null = null;
      let request: Subscription | undefined;
      let phase = 0;
      let source: any;
      let closed = false;

      const releaseResources = () => {
        worker?.terminate();
        worker = undefined;
        if (workerBlobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(workerBlobUrl);
          workerBlobUrl = null;
        }
        request?.unsubscribe();
        request = undefined;
      };

      const fail = (reason: string) => {
        if (closed) {
          return;
        }
        closed = true;
        clearTimeout(timer);
        releaseResources();
        observer.next({ status: 'unresolved', reason });
        observer.complete();
      };

      if (typeof Worker === 'undefined') {
        fail('This browser cannot check RGB files.');
        return;
      }

      const timer = setTimeout(() => fail('The check took too long.'), 30000);

      const startBoundWorker = (bundle: VerifiedRgbAssetBundle) => {
        if (closed) {
          return;
        }
        if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
          fail('This browser cannot bind verified RGB worker bytes safely.');
          return;
        }
        try {
          const boundSource = buildBoundRgbWorkerSource(bundle);
          workerBlobUrl = URL.createObjectURL(new Blob([boundSource], { type: 'application/javascript' }));
          worker = new Worker(workerBlobUrl);
        } catch {
          fail('Not available right now.');
          return;
        }
        worker.onerror = () => fail('Not available right now.');
        worker.onmessage = (event) => {
          if (closed) {
            return;
          }
          const result = event.data as RgbResult;
          if (!result || !['valid', 'invalid', 'unresolved', 'malformed', 'warnings'].includes(result.status)) {
            fail('Not available right now.');
            return;
          }
          if (phase === 0 && result.status === 'unresolved' && Array.isArray(result.anchor_txids) && result.anchor_txids.length) {
            const ids = [...new Set(result.anchor_txids)];
            if (ids.length > 256 || ids.some((id) => !/^[0-9a-f]{64}$/.test(id))) {
              fail('This file has too many transactions.');
              return;
            }
            phase = 1;
            const prefix = network === this.state.env.ROOT_NETWORK ? '' : '/' + network;
            const batches = [];
            for (let i = 0; i < ids.length; i += 16) {
              batches.push(this.http.post<any>(prefix + '/api/v1/intelligence/rgb/anchors', { txids: ids.slice(i, i + 16) }));
            }
            request = forkJoin(batches).subscribe({
              next: (responses) => {
                const witnesses: any = {};
                let checkpoint: string | undefined;
                for (const response of responses) {
                  if (
                    response?.source?.network !== network ||
                    typeof response.source.block_hash !== 'string' ||
                    !/^[0-9a-f]{64}$/.test(response.source.block_hash) ||
                    !response.witnesses ||
                    !Array.isArray(response.unresolved) ||
                    (checkpoint && checkpoint !== response.source.block_hash)
                  ) {
                    fail('Not available right now.');
                    return;
                  }
                  checkpoint = response.source.block_hash;
                  source = response.source;
                  if (Object.keys(response.witnesses).some((id) => !ids.includes(id))) {
                    fail('Not available right now.');
                    return;
                  }
                  Object.assign(witnesses, response.witnesses);
                }
                worker?.postMessage({ consignment: trimmed, network, witnesses });
              },
              error: () => fail('Not available right now.'),
            });
          } else {
            closed = true;
            clearTimeout(timer);
            releaseResources();
            observer.next({ ...result, source });
            observer.complete();
          }
        };
        // Transfer the exact SHA-256 verified WASM bytes into the isolated worker first.
        const wasmCopy = bundle.wasmBytes.slice().buffer;
        worker.postMessage({ __rgbVerifiedWasm: wasmCopy }, [wasmCopy]);
        worker.postMessage({ consignment: trimmed, network, witnesses: {} });
      };

      // Always verify packaged manifest and all three artifact SHA-256 digests
      // against the trusted release and bind execution strictly to those verified
      // in-memory bytes (zero secondary network fetches, zero TOCTOU window).
      const baseUri = typeof document !== 'undefined' ? document.baseURI : '';
      if (!/^https?:\/\//i.test(baseUri)) {
        fail('RGB engine origin cannot be verified.');
        return;
      }

      const cachedBundle = this.verifiedBundles.get(baseUri);
      if (cachedBundle) {
        startBoundWorker(cachedBundle);
      } else {
        void verifyPackagedRgbManifest(baseUri).then((check) => {
          if (closed) {
            return;
          }
          if (check.ok === false) {
            fail('reason' in check ? check.reason : 'RGB engine integrity verification failed.');
            return;
          }
          this.verifiedBundles.set(baseUri, check.bundle);
          startBoundWorker(check.bundle);
        });
      }

      return () => {
        closed = true;
        clearTimeout(timer);
        releaseResources();
      };
    });
  }
}
