import axios from 'axios';
import http from 'http';
import { createHash } from 'crypto';
import config from '../../config';
import bitcoinClient from './bitcoin-client';
import { AddressSourceCheckpoint, verifyAddressSource } from './address-source-checkpoint';
import { IEsploraApi } from './esplora-api.interface';
import { ReconstructionError, ReconstructionOutput, ReconstructionSnapshot, ReconstructionSource } from './utxo-reconstruction.service';

const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export const MEMPOOL_IDENTITY_PAGE_SIZE = 10000;
export const MEMPOOL_IDENTITY_MAX_TXIDS = 500000;
export const MEMPOOL_CHURN_MAX_RETRIES = 2;
const MEMPOOL_HTTP_MAX_BYTES = 64 * 1024 * 1024;
const TXID_HEX_RE = /^[0-9a-f]{64}$/;
export interface CanonicalAnchorProof { heightAtomic: string; blockHash: string }
export type AnchoredReconstructionSnapshot = ReconstructionSnapshot & { canonicalAnchor?: CanonicalAnchorProof };
export type ConfirmedReconstructionSnapshot = Omit<AnchoredReconstructionSnapshot, 'mempoolIdentity'> & { mempoolIdentity: null };
export type GlobalReconstructionSnapshot = AnchoredReconstructionSnapshot & {
  globalMempool: { transactionCount: number; sequenceAtomic: string; txids: string[] | null };
};
export interface ExactMempoolIdentityDigest {
  count: number;
  digest: string;
  sampleTxids: string[] | null;
}
export interface ReconstructionSourceOptions {
  maxMempoolTxids?: number;
  mempoolPageSize?: number;
  churnMaxRetries?: number;
  churnRetryDelayMs?: number;
}
export class ReconstructionAcquisitionError extends ReconstructionError {
  constructor(public readonly phase: string, public readonly upstreamStatus: number | undefined, public readonly causeCode: string) {
    super(causeCode === 'DEADLINE' ? 504 : 503, 'Bounded reconstruction source acquisition failed');
  }
}
class MempoolChurnError extends ReconstructionError {
  constructor(message: string) {
    super(409, message);
  }
}
const active = (signal: AbortSignal): void => { if (signal.aborted) throw new ReconstructionError(499, 'Reconstruction cancelled or exceeded its deadline'); };
const sleep = (ms: number, signal: AbortSignal): Promise<void> => {
  active(signal);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = (): void => { clearTimeout(timer); reject(new ReconstructionError(499, 'Reconstruction cancelled or exceeded its deadline')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
};
/**
 * Bounded, paged exact mempool identity digest.
 * Distinguishes excess capacity (503) from malformed or duplicate contract data (422),
 * never truncates, validates and hashes in bounded pages with cancellation fences,
 * and avoids multi-copy JSON serialization or duplicate Set allocations.
 */
export function computeExactMempoolIdentity(
  data: unknown,
  signal: AbortSignal,
  options?: { maxTxids?: number; pageSize?: number },
): ExactMempoolIdentityDigest {
  active(signal);
  if (!Array.isArray(data)) {
    throw new ReconstructionError(422, 'Exact mempool identity has an invalid contract');
  }
  const maxTxids = options?.maxTxids ?? MEMPOOL_IDENTITY_MAX_TXIDS;
  const pageSize = Math.max(1, options?.pageSize ?? MEMPOOL_IDENTITY_PAGE_SIZE);
  const count = data.length;
  if (count > maxTxids) {
    throw new ReconstructionError(503, `Exact mempool snapshot (${count}) exceeds bounded verification capacity (${maxTxids})`);
  }
  const sorted = new Array<string>(count);
  for (let start = 0; start < count; start += pageSize) {
    active(signal);
    const end = Math.min(start + pageSize, count);
    for (let i = start; i < end; i++) {
      const id = data[i];
      if (typeof id !== 'string' || !TXID_HEX_RE.test(id)) {
        throw new ReconstructionError(422, 'Exact mempool identity contains a malformed transaction identifier');
      }
      sorted[i] = id;
    }
  }
  active(signal);
  sorted.sort();
  const hasher = createHash('sha256');
  hasher.update(`${count}:`);
  let prev = '';
  for (let start = 0; start < count; start += pageSize) {
    active(signal);
    const end = Math.min(start + pageSize, count);
    for (let i = start; i < end; i++) {
      const current = sorted[i];
      if (i > 0 && current === prev) {
        throw new ReconstructionError(422, 'Exact mempool identity contains duplicate transaction identifiers');
      }
      prev = current;
      hasher.update(current);
      hasher.update('\n');
    }
  }
  active(signal);
  return {
    count,
    digest: hasher.digest('hex'),
    sampleTxids: count <= 100 ? sorted : null,
  };
}

const yieldEventLoop = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new ReconstructionError(499, 'Reconstruction cancelled or exceeded its deadline'));
      return;
    }
    setImmediate(() => {
      if (signal.aborted) {
        reject(new ReconstructionError(499, 'Reconstruction cancelled or exceeded its deadline'));
      } else {
        resolve();
      }
    });
  });

/**
 * Event-loop-friendly paged async exact mempool identity digest (Fresh21 §16.1).
 * Yields between bounded pages so 104,191+ txid digests never starve timers or
 * concurrent health/fee endpoints, while keeping exact full-set SHA-256 identity.
 *
 * @asyncUnsafe
 */
export async function computeExactMempoolIdentityAsync(
  data: unknown,
  signal: AbortSignal,
  options?: { maxTxids?: number; pageSize?: number },
): Promise<ExactMempoolIdentityDigest> {
  active(signal);
  if (!Array.isArray(data)) {
    throw new ReconstructionError(422, 'Exact mempool identity has an invalid contract');
  }
  const maxTxids = options?.maxTxids ?? MEMPOOL_IDENTITY_MAX_TXIDS;
  const pageSize = Math.max(1, options?.pageSize ?? MEMPOOL_IDENTITY_PAGE_SIZE);
  const count = data.length;
  if (count > maxTxids) {
    throw new ReconstructionError(503, `Exact mempool snapshot (${count}) exceeds bounded verification capacity (${maxTxids})`);
  }
  const sorted = new Array<string>(count);
  for (let start = 0; start < count; start += pageSize) {
    if (start > 0) {
      await yieldEventLoop(signal);
    }
    active(signal);
    const end = Math.min(start + pageSize, count);
    for (let i = start; i < end; i++) {
      const id = data[i];
      if (typeof id !== 'string' || !TXID_HEX_RE.test(id)) {
        throw new ReconstructionError(422, 'Exact mempool identity contains a malformed transaction identifier');
      }
      sorted[i] = id;
    }
  }
  if (count > pageSize) {
    await yieldEventLoop(signal);
  }
  active(signal);
  sorted.sort();
  const hasher = createHash('sha256');
  hasher.update(`${count}:`);
  let prev = '';
  for (let start = 0; start < count; start += pageSize) {
    if (start > 0) {
      await yieldEventLoop(signal);
    }
    active(signal);
    const end = Math.min(start + pageSize, count);
    for (let i = start; i < end; i++) {
      const current = sorted[i];
      if (i > 0 && current === prev) {
        throw new ReconstructionError(422, 'Exact mempool identity contains duplicate transaction identifiers');
      }
      prev = current;
      hasher.update(current);
      hasher.update('\n');
    }
  }
  active(signal);
  return {
    count,
    digest: hasher.digest('hex'),
    sampleTxids: count <= 100 ? sorted : null,
  };
}
/** Pinned configured origin: reconstruction never silently changes providers. */
export class EsploraReconstructionSource implements ReconstructionSource {
  private origin: string;
  private sourceId: string;
  private socketPath: string | undefined;
  private maxMempoolTxids: number;
  private mempoolPageSize: number;
  private churnMaxRetries: number;
  private churnRetryDelayMs: number;
  private http = axios.create({ timeout: 10000, maxContentLength: MEMPOOL_HTTP_MAX_BYTES, maxBodyLength: 1024 * 1024 });
  constructor(options?: ReconstructionSourceOptions) {
    this.maxMempoolTxids = options?.maxMempoolTxids ?? MEMPOOL_IDENTITY_MAX_TXIDS;
    this.mempoolPageSize = options?.mempoolPageSize ?? MEMPOOL_IDENTITY_PAGE_SIZE;
    this.churnMaxRetries = options?.churnMaxRetries ?? MEMPOOL_CHURN_MAX_RETRIES;
    this.churnRetryDelayMs = options?.churnRetryDelayMs ?? 25;
    const nativeHttp = config.MEMPOOL.BACKEND === 'electrum' ? config.ELECTRUM.ADDRESS_HTTP_URL : undefined;
    if ((config.MEMPOOL.BACKEND !== 'esplora' && !nativeHttp) || !['mainnet', 'signet', 'testnet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK)) {
      throw new ReconstructionError(503, 'Bounded reconstruction requires an explicitly configured Bitcoin history source');
    }
    this.socketPath = nativeHttp ? undefined : config.ESPLORA.UNIX_SOCKET_PATH || undefined;
    this.origin = nativeHttp || (this.socketPath ? 'http://api' : config.ESPLORA.REST_API_URL.replace(/\/$/, ''));
    const url = new URL(this.origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new ReconstructionError(503, 'Invalid configured reconstruction origin');
    if (nativeHttp) {
      if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) || url.pathname !== '/') {
        throw new ReconstructionError(503, 'Native reconstruction requires the explicitly qualified loopback HTTP reader');
      }
      this.origin = url.origin;
      this.http = axios.create({ timeout: 10000, maxContentLength: MEMPOOL_HTTP_MAX_BYTES, maxBodyLength: 1024 * 1024,
        httpAgent: new http.Agent({ keepAlive: true, maxSockets: 1, maxTotalSockets: 1 }), proxy: false, maxRedirects: 0 });
    }
    this.sourceId = hash(JSON.stringify({ origin: this.origin, socket: this.socketPath || null, network: config.MEMPOOL.NETWORK,
      ...(nativeHttp ? { backend: 'electrum' } : {}) }));
  }
  /** @asyncUnsafe */
  private async get<T>(path: string, signal: AbortSignal): Promise<T> {
    active(signal);
    try {
      const response = await this.http.get<T>(this.origin + path, { signal, socketPath: this.socketPath }); active(signal); return response.data;
    } catch (error) {
      active(signal);
      const phase = path.includes('/txs/chain') ? 'confirmed-history' : path.includes('/txs/mempool') ? 'address-mempool'
        : path === '/mempool/txids' ? 'index-mempool-identity' : path.startsWith('/address/') ? 'address-statistics' : 'index-chain-checkpoint';
      throw new ReconstructionAcquisitionError(phase, axios.isAxiosError(error) ? error.response?.status : undefined,
        axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code || '') ? 'DEADLINE' : 'UPSTREAM_UNAVAILABLE');
    }
  }
  /** @asyncUnsafe */
  private async rpc(method: string, params: unknown[], signal: AbortSignal): Promise<any> {
    active(signal);
    try { const result = await bitcoinClient.rpc.call(method, params, { signal }); active(signal); return result; }
    catch (error) {
      active(signal);
      throw new ReconstructionAcquisitionError('core-' + method, undefined,
        error instanceof Error && /deadline|timeout|timed out/i.test(error.message) ? 'DEADLINE' : 'UPSTREAM_UNAVAILABLE');
    }
  }
  /** Bounded read-only batches use the transport's checked response ordering. @asyncUnsafe */
  private async rpcBatch(calls: { method: 'gettxout' | 'getblockhash'; params: unknown[] }[], signal: AbortSignal): Promise<any[]> {
    active(signal);
    if (calls.length < 1 || calls.length > 20) throw new ReconstructionError(400, 'Independent Core verification batch exceeds 20');
    try {
      const rows = await bitcoinClient.rpc.call(calls, [], { signal });
      active(signal);
      if (!Array.isArray(rows) || rows.length !== calls.length) throw new ReconstructionError(409, 'Independent Core verification batch has an invalid shape');
      return rows;
    } catch (error) {
      active(signal);
      if (error instanceof ReconstructionError) throw error;
      throw new ReconstructionAcquisitionError('core-output-verification', undefined,
        error instanceof Error && /deadline|timeout|timed out/i.test(error.message) ? 'DEADLINE' : 'UPSTREAM_UNAVAILABLE');
    }
  }
  /** @asyncUnsafe */
  async snapshot(address: string, signal: AbortSignal, anchor?: AddressSourceCheckpoint): Promise<AnchoredReconstructionSnapshot> {
    return this.acquire(address, signal, true, anchor) as Promise<AnchoredReconstructionSnapshot>;
  }
  /** Explicit successor acquisition; existing V1/V2/V3 snapshots do not retain these global IDs. @asyncUnsafe */
  async snapshotWithGlobalMempool(address: string, signal: AbortSignal, anchor?: AddressSourceCheckpoint): Promise<GlobalReconstructionSnapshot> {
    return this.acquire(address, signal, true, anchor, true) as Promise<GlobalReconstructionSnapshot>;
  }
  /** Independent exact transaction bytes from both configured native sources. @asyncUnsafe */
  async readGlobalTransactionHex(txid: string, signal: AbortSignal): Promise<string> {
    if (!/^[0-9a-f]{64}$/.test(txid)) throw new ReconstructionError(400, 'Invalid global transaction identifier');
    const [core, indexed] = await Promise.all([this.rpc('getrawtransaction', [txid, false], signal), this.get<string>('/tx/' + txid + '/hex', signal)]);
    active(signal);
    if (typeof core !== 'string' || core.length < 20 || core.length > 1048576 || !/^(?:[0-9a-f]{2})+$/.test(core) || indexed !== core) throw new ReconstructionError(409, 'Independent global transaction bytes are unavailable or differ');
    return core;
  }
  /** Chain-bound progress deliberately excludes global mempool acquisition. */
  async confirmedSnapshot(address: string, signal: AbortSignal, anchor?: AddressSourceCheckpoint): Promise<ConfirmedReconstructionSnapshot> {
    return this.acquire(address, signal, false, anchor) as Promise<ConfirmedReconstructionSnapshot>;
  }
  /** @asyncUnsafe */
  private async acquire(address: string, signal: AbortSignal, exactMempool: boolean, anchor?: AddressSourceCheckpoint, includeGlobal = false): Promise<AnchoredReconstructionSnapshot | ConfirmedReconstructionSnapshot> {
    const maxAttempts = exactMempool ? 1 + Math.max(0, this.churnMaxRetries) : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await this.acquireOnce(address, signal, exactMempool, anchor, includeGlobal);
      } catch (error) {
        if (error instanceof MempoolChurnError && attempt + 1 < maxAttempts) {
          await sleep(this.churnRetryDelayMs, signal);
          continue;
        }
        throw error;
      }
    }
    throw new ReconstructionError(409, 'Active chain or exact mempool identity moved during source acquisition');
  }
  /** @asyncUnsafe */
  private async acquireOnce(address: string, signal: AbortSignal, exactMempool: boolean, anchor?: AddressSourceCheckpoint, includeGlobal = false): Promise<AnchoredReconstructionSnapshot | ConfirmedReconstructionSnapshot> {
    active(signal);
    const before = await this.rpc('getblockchaininfo', [], signal);
    if (before.initialblockdownload !== false) throw new ReconstructionError(503, 'Owned Core is not ready for exact reconstruction');
    const rawTip = await this.get<unknown>('/blocks/tip/height', signal);
    if (!/^(?:0|[1-9][0-9]*)$/.test(String(rawTip))) throw new ReconstructionError(503, 'Invalid indexed tip');
    const tip = Number(rawTip);
    if (!Number.isSafeInteger(tip) || tip !== before.blocks) throw new ReconstructionError(409, 'Core and index must share the exact active tip for reconstruction');
    let checkpoint: AddressSourceCheckpoint;
    try {
      checkpoint = await verifyAddressSource(tip, height => this.get('/block-height/' + height, signal),
        { rpc: { call: (method: string, params: unknown[]) => this.rpc(method, params, signal) } }, 15000, signal);
    } catch (error) {
      active(signal);
      // These are the helper's explicit identity failures, not transport/deadline errors.
      if (error instanceof Error && [
        'Owned node network checkpoint is invalid', 'Configured Signet challenge is not attested by the owned node',
        'Signet identity requires a non-genesis checkpoint', 'Address source differs from the owned active chain',
        'Owned checkpoint moved during address source verification',
      ].includes(error.message)) throw new ReconstructionError(409, error.message);
      throw error;
    }
    active(signal);
    let canonicalAnchor: CanonicalAnchorProof | undefined;
    if (anchor) {
      if (checkpoint.network !== anchor.network || checkpoint.genesisHash !== anchor.genesisHash ||
          checkpoint.signetChallenge !== anchor.signetChallenge || checkpoint.blockHeight < anchor.blockHeight) {
        throw new ReconstructionError(409, 'Original confirmed anchor context changed');
      }
      const [coreHash, indexHash] = await Promise.all([
        this.rpc('getblockhash', [anchor.blockHeight], signal), this.get('/block-height/' + anchor.blockHeight, signal),
      ]);
      if (coreHash !== anchor.blockHash || indexHash !== anchor.blockHash) throw new ReconstructionError(409, 'Original confirmed anchor is no longer canonical');
      canonicalAnchor = { heightAtomic: String(anchor.blockHeight), blockHash: anchor.blockHash };
    }
    const [summary, indexMempool, coreMempool, addressInfo] = await Promise.all([
      this.get<IEsploraApi.Address>('/address/' + encodeURIComponent(address), signal),
      exactMempool ? this.get<unknown>('/mempool/txids', signal) : Promise.resolve(null),
      exactMempool ? this.rpc('getrawmempool', [false, true], signal) : Promise.resolve(null),
      this.rpc('validateaddress', [address], signal),
    ]);
    if (addressInfo?.isvalid !== true || typeof addressInfo.scriptPubKey !== 'string' || !/^(?:[0-9a-f]{2})+$/.test(addressInfo.scriptPubKey)) throw new ReconstructionError(400, 'Address is invalid for the configured Core source');
    if (exactMempool && (!coreMempool || !Number.isSafeInteger(coreMempool.mempool_sequence) || coreMempool.mempool_sequence < 0)) throw new ReconstructionError(503, 'Core did not provide an exact mempool sequence');
    const mempoolOpts = { maxTxids: this.maxMempoolTxids, pageSize: this.mempoolPageSize };
    const indexIdentity = exactMempool ? await computeExactMempoolIdentityAsync(indexMempool, signal, mempoolOpts) : null;
    const coreIdentity = exactMempool ? await computeExactMempoolIdentityAsync(coreMempool.txids, signal, mempoolOpts) : null;
    if (exactMempool && (indexIdentity!.count !== coreIdentity!.count || indexIdentity!.digest !== coreIdentity!.digest)) {
      throw new MempoolChurnError('Index and Core mempool identities differ');
    }
    const [after, afterMempool, afterTip] = await Promise.all([
      this.rpc('getblockchaininfo', [], signal), exactMempool ? this.rpc('getrawmempool', [false, true], signal) : Promise.resolve(null), this.get('/blocks/tip/hash', signal),
    ]);
    if (after.initialblockdownload !== false || after.bestblockhash !== before.bestblockhash || after.blocks !== before.blocks ||
        after.signet_challenge !== before.signet_challenge || afterTip !== checkpoint.blockHash) {
      throw new ReconstructionError(409, exactMempool ? 'Active chain or exact mempool identity moved during source acquisition' : 'Active chain moved during confirmed source acquisition');
    }
    if (exactMempool) {
      if (!afterMempool || afterMempool.mempool_sequence !== coreMempool.mempool_sequence) {
        throw new MempoolChurnError('Active chain or exact mempool identity moved during source acquisition');
      }
      const afterIdentity = await computeExactMempoolIdentityAsync(afterMempool.txids, signal, mempoolOpts);
      if (afterIdentity.count !== coreIdentity!.count || afterIdentity.digest !== coreIdentity!.digest) {
        throw new MempoolChurnError('Active chain or exact mempool identity moved during source acquisition');
      }
    }
    return {
      checkpoint,
      sourceId: this.sourceId,
      mempoolIdentity: exactMempool ? hash(JSON.stringify({ digest: coreIdentity!.digest, count: coreIdentity!.count, sequence: coreMempool.mempool_sequence })) : null,
      scriptPubKey: addressInfo.scriptPubKey,
      summary,
      ...(canonicalAnchor ? { canonicalAnchor } : {}),
      ...(includeGlobal ? { globalMempool: { transactionCount: coreIdentity!.count, sequenceAtomic: String(coreMempool.mempool_sequence), txids: coreIdentity!.sampleTxids } } : {}),
    };
  }
  history(address: string, after: string | undefined, limit: number, signal: AbortSignal): Promise<IEsploraApi.Transaction[]> {
    if (after && !/^[0-9a-f]{64}$/.test(after)) throw new ReconstructionError(400, 'Invalid native history cursor');
    return this.get(`/address/${encodeURIComponent(address)}/txs/chain${after ? '/' + after : ''}?max_txs=${limit}`, signal);
  }
  /** Independent canonical block hashes for a bounded confirmed history page. @asyncUnsafe */
  async verifyHistoryBlocks(rows: IEsploraApi.Transaction[], signal: AbortSignal): Promise<void> {
    active(signal);
    if (!Array.isArray(rows) || rows.length > 100) throw new ReconstructionError(422, 'Confirmed canonical history page exceeds 100');
    const heights = new Map<number, string>();
    for (const row of rows) {
      const { block_height: height, block_hash: blockHash, confirmed } = row.status || {};
      if (confirmed !== true || !Number.isSafeInteger(height) || height! < 0 || !/^[0-9a-f]{64}$/.test(blockHash || '')) throw new ReconstructionError(422, 'Invalid confirmed history block identity');
      if (heights.has(height!) && heights.get(height!) !== blockHash) throw new ReconstructionError(409, 'History page disagrees at one canonical height');
      heights.set(height!, blockHash!);
    }
    const entries = [...heights.entries()];
    for (let offset = 0; offset < entries.length; offset += 20) {
      const batch = entries.slice(offset, offset + 20);
      const hashes = await this.rpcBatch(batch.map(([height]) => ({ method: 'getblockhash', params: [height] })), signal);
      active(signal);
      hashes.forEach((blockHash, index) => { if (blockHash !== batch[index][1]) throw new ReconstructionError(409, 'History block differs from independently observed canonical Core block'); });
    }
  }
  mempool(address: string, limit: number, signal: AbortSignal): Promise<IEsploraApi.Transaction[]> {
    return this.get(`/address/${encodeURIComponent(address)}/txs/mempool?max_txs=${limit}`, signal);
  }
  /** @asyncUnsafe */
  async verifyOutputs(outputs: ReconstructionOutput[], signal: AbortSignal, checkpoint: AddressSourceCheckpoint): Promise<void> {
    if (outputs.length > 100) throw new ReconstructionError(400, 'Independent output verification batch exceeds 100');
    if (!outputs.length) return;
    active(signal);
    let response;
    try {
      response = await this.http.post<IEsploraApi.Outspend[]>(this.origin + '/internal/txs/outspends/by-outpoint', outputs.map(output => `${output.txid}:${output.vout}`), { signal, socketPath: this.socketPath });
    } catch (error) {
      active(signal);
      throw new ReconstructionAcquisitionError('index-outspends', axios.isAxiosError(error) ? error.response?.status : undefined,
        axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code || '') ? 'DEADLINE' : 'UPSTREAM_UNAVAILABLE');
    }
    active(signal);
    if (!Array.isArray(response.data) || response.data.length !== outputs.length || response.data.some(row => row?.spent !== false || row.txid != null || row.vin != null || row.status != null)) throw new ReconstructionError(409, 'Index outspend readback does not confirm every candidate output is unspent');
    // One live read-only batch at a time, at most twenty calls: network latency
    // cannot multiply across one hundred outputs, and every original fence stays.
    const heights = [...new Set(outputs.filter(output => output.status.confirmed).map(output => output.status.block_height!))];
    const hashes = new Map<number, string>();
    for (let start = 0; start < heights.length; start += 20) {
      const batch = heights.slice(start, start + 20);
      const rows = await this.rpcBatch(batch.map(height => ({ method: 'getblockhash', params: [height] })), signal);
      batch.forEach((height, index) => hashes.set(height, rows[index]));
    }
    for (let start = 0; start < outputs.length; start += 20) {
      active(signal);
      const batch = outputs.slice(start, start + 20);
      const rows = await this.rpcBatch(batch.map(output => ({ method: 'gettxout', params: [output.txid, output.vout, true] })), signal);
      batch.forEach((output, index) => {
        const live = rows[index];
        if (!live || typeof live.value !== 'number' || !Number.isFinite(live.value) || live.value < 0 || live.value > 21000000 ||
            Number(live.value.toFixed(8)) !== live.value ||
            live.value.toFixed(8) !== (output.value / 100000000).toFixed(8) ||
            live.bestblock !== checkpoint.blockHash || live.scriptPubKey?.hex !== output.scriptpubkey || !Number.isSafeInteger(live.confirmations) || live.confirmations < 0 ||
            (live.confirmations > 0) !== output.status.confirmed) throw new ReconstructionError(409, 'Independent Core UTXO readback differs from reconstructed output');
        if (output.status.confirmed) {
          const height = output.status.block_height!;
          if (live.confirmations !== checkpoint.blockHeight - height + 1) throw new ReconstructionError(409, 'Core confirmations differ from reconstructed funding height');
          if (hashes.get(height) !== output.status.block_hash) throw new ReconstructionError(409, 'Reconstructed funding block differs from the owned active chain');
        }
      });
    }
  }
}
