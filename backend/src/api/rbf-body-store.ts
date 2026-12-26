/// <reference lib="es2021.weakref" />
import * as fs from 'fs';
import { FileHandle } from 'fs/promises';
import { createHash, randomUUID } from 'crypto';
import { join, resolve } from 'path';
import { captureHistoryJson } from './intelligence/time-machine/history-json';
import { RbfRawBackingCandidate } from './rbf-raw-backing';
import { isTransientDiskError, RbfSnapshotError, RBF_SNAPSHOT_MAX_BYTES } from './rbf-snapshot';
import { scanRbfCompactClosure } from './rbf-compact-closure';
import { RbfMetadataInput } from './rbf-metadata';
import logger from '../logger';

export interface RbfBodyReference { txid: string; bytes: number; sha256: string; file?: string; source?: string; sourceFile?: string; sourceBytes?: number }
type RecordBody = RbfBodyReference & { chunks?: string[]; backing?: RbfRawBackingCandidate; writing?: boolean; memoryReaders?: number; live?: WeakRef<{ txid: string }>; verifiedIdentity?: fs.BigIntStats };
/** Segments persisted together by one flush. */
const RBF_BODY_WRITE_GROUP = 16;
/** Tries to read back a segment whose sync failed. With the cache's pauses that is several minutes. */
const RBF_RECALL_TRIES = 10;
/** Not a verdict on the data: the next flush tries again. */
const later = (message: string): Error => Object.assign(new Error(message), { code: 'EAGAIN' });
const invalid = (): never => { throw new RbfSnapshotError('snapshot-invalid'); };
const cancelled = (signal?: AbortSignal): void => { if (signal?.aborted) { throw new RbfSnapshotError('snapshot-read-failed'); } };
const same = (a: fs.BigIntStats, b: fs.BigIntStats): boolean => a.dev === b.dev && a.ino === b.ino
  && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;

/** Complete bodies are kept apart from compact graph metadata. One owner writes immutable segments.
 * Memory-only mode preserves the offered response with an explicit encoded-retention admission fence.
 */
export class RbfBodyCleanupError extends Error {
  constructor(public readonly primary: unknown, public readonly cleanup: unknown) {
    super('RBF body persistence failed and descriptor cleanup failed');
    this.name = 'RbfBodyCleanupError';
  }
}

export const RBF_SEGMENT_READERS = 2;
const RBF_SMALL_SEGMENT_BYTES = 256 * 1024;

export class RbfBodyStore {
  private records = new Map<string, RecordBody>();
  private pendingBytes = 0;
  private responseBytes = 0;
  private root?: string;
  private writing?: Promise<void>;
  private failure?: unknown;
  private accepting = true;
  private owners = new Set<Promise<void>>();
  private backings = new Set<RbfRawBackingCandidate>();
  private ownedSegments = new Map<string, fs.BigIntStats>();
  /** Segments written since the last history index was published, not yet known to be on the disk. */
  private unsynced = new Set<string>();
  /** Segments whose sync failed, with the tries to read them back. A later sync can report success for data the system already gave up on. */
  private suspect = new Map<string, number>();
  /** Such segments once their body is written elsewhere or gone. No index may name one until it is reclaimed. */
  private abandoned = new Set<string>();
  get count(): number { return this.records.size; }
  get activeReads(): number { return this.owners.size; }
  get retainedEncodedBytes(): number { return this.pendingBytes; }
  has(txid: string): boolean { return this.records.has(txid); }

  /** No partial batch is installed when capture/size/schema fails. */
  captureBatch(bodies: Array<{ txid: string }>, trackLive = true): void {
    if (!this.accepting || this.failure) { throw new RbfSnapshotError('snapshot-restore-failed'); }
    const staged = new Map<string, RecordBody>(); let bytes = 0;
    for (const body of bodies) {
      if (!/^[0-9a-f]{64}$/.test(body.txid)) { return invalid(); }
      if (this.records.has(body.txid) || staged.has(body.txid)) { continue; }
      let captured: ReturnType<typeof captureHistoryJson>;
      const remaining = RBF_SNAPSHOT_MAX_BYTES - this.pendingBytes - bytes;
      if (remaining < 1) { throw new RbfSnapshotError('snapshot-oversize'); }
      try { captured = captureHistoryJson(body, remaining); }
      catch (e) { throw new RbfSnapshotError(e instanceof TypeError ? 'snapshot-invalid' : 'snapshot-oversize'); }
      bytes += captured.bytes;
      staged.set(body.txid, { txid: body.txid, bytes: captured.bytes, sha256: captured.sha256, chunks: captured.chunks,
        ...(trackLive ? { live: new WeakRef(body) } : {}) });
    }
    if (this.records.size + staged.size > 100_000) { throw new RbfSnapshotError('snapshot-oversize'); }
    for (const [id, record] of staged) { this.records.set(id, record); }
    this.pendingBytes += bytes;
  }

  /** Called before the mempool releases its strong owner. Preserve the final full DTO, not a field whitelist. */
  freezeLive(body: { txid: string }, detach = true): boolean {
    const previous = this.records.get(body.txid);
    if (!previous || previous.live?.deref() !== body) { return false; }
    let captured: ReturnType<typeof captureHistoryJson>;
    try { captured = captureHistoryJson(body, RBF_SNAPSHOT_MAX_BYTES - this.pendingBytes); }
    catch { throw new RbfSnapshotError('snapshot-oversize'); }
    if (captured.sha256 === previous.sha256) { if (detach) { previous.live = undefined; } return true; }
    this.records.delete(body.txid); this.releaseEncoded(previous);
    this.records.set(body.txid, { txid: body.txid, bytes: captured.bytes, sha256: captured.sha256, chunks: captured.chunks,
      ...(!detach ? { live: new WeakRef(body) } : {}) });
    this.pendingBytes += captured.bytes;
    return true;
  }

  liveInputs(): RbfMetadataInput[] {
    return [...this.records.values()].flatMap(record => {
      const live = record.live?.deref(); return live ? [live as RbfMetadataInput] : [];
    });
  }

  /** Tells about each body right after it was taken, because the memory limit can end this halfway. */
  refreshLive(refreshed: (body: RbfMetadataInput) => void): void {
    for (const record of [...this.records.values()]) {
      const live = record.live?.deref(); if (!live) { continue; }
      this.freezeLive(live, false); refreshed(live as RbfMetadataInput);
    }
  }

  /** Only this owner-created segments are eligible. No directory scan or legacy-source deletion.
   * One complete pass runs without await, so admission cannot race the idle check. A fixed
   * slice reclaimed slower than segments were written and exhausted the owned-segment bound.
   * Crash-orphan files are preserved for separate, independently qualified offline maintenance.
   */
  maintainSegments(protectedFiles: ReadonlySet<string>): void {
    if (!this.root || this.writing || this.owners.size || this.failure) { return; }
    const active = new Set([...this.records.values()].flatMap(record => record.file ? [record.file] : []));
    for (const file of this.ownedSegments.keys()) {
      if (active.has(file) || protectedFiles.has(file)) { continue; }
      const path = join(this.root, file), stat = fs.lstatSync(path, { bigint: true });
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n || !same(stat, this.ownedSegments.get(file)!)) {
        throw new RbfSnapshotError('snapshot-changed');
      }
      fs.unlinkSync(path); this.ownedSegments.delete(file); this.unsynced.delete(file); this.suspect.delete(file); this.abandoned.delete(file);
    }
  }

  adopt(backing: RbfRawBackingCandidate, sourceFile?: string): void {
    if (!this.accepting || this.failure) { throw new RbfSnapshotError('snapshot-restore-failed'); }
    const source = backing.sourceDescriptor(), ranges = backing.rangeReferences();
    if (this.records.size + ranges.length > 100_000) { throw new RbfSnapshotError('snapshot-oversize'); }
    for (const range of ranges) {
      if (this.records.has(range.txid)) { return invalid(); }
    }
    for (const range of ranges) { this.records.set(range.txid, { txid: range.txid, bytes: range.bytes,
      sha256: range.sha256, source: source.sourceSha256, sourceFile, sourceBytes: source.sourceBytes, backing }); }
    this.backings.add(backing);
  }

  remove(txid: string): void {
    const record = this.records.get(txid);
    this.records.delete(txid);
    if (record) { this.releaseEncoded(record); }
    // Immutable evidence files/backings are retained; no reader-owned file is unlinked here.
  }

  private releaseEncoded(record: RecordBody): void {
    if (record.chunks && !record.writing && !record.memoryReaders && (record.file || this.records.get(record.txid) !== record)) {
      this.pendingBytes -= record.bytes; record.chunks = undefined;
    }
  }

  references(ids: Iterable<string>): RbfBodyReference[] {
    return Array.from(ids, txid => {
      const record = this.records.get(txid); if (!record) { return invalid(); }
      return this.reference(record);
    });
  }

  private reference(record: RecordBody): RbfBodyReference {
    return { txid: record.txid, bytes: record.bytes, sha256: record.sha256, ...(record.file ? { file: record.file } : {}),
      ...(record.source ? { source: record.source, sourceFile: record.sourceFile, sourceBytes: record.sourceBytes } : {}) };
  }

  /** Full immutable inputs are revalidated before installing any reference or returning metadata.
   * @asyncUnsafe Missing/tampered/foreign inputs reject the complete restore, never install a prefix.
   */
  async loadReferences(refs: RbfBodyReference[], network: string, stopped: () => boolean = () => false): Promise<RbfMetadataInput[]> {
    if (!this.root || this.records.size || refs.length > 100_000) { return invalid(); }
    const staged = new Map<string, RecordBody>(), inputs: RbfMetadataInput[] = [], segments: { record: RecordBody; index: number }[] = [];
    const sources = new Map<string, { backing: RbfRawBackingCandidate; inputs: Map<string, RbfMetadataInput>; file: string }>();
    try {
      for (const ref of refs) {
        if (!/^[0-9a-f]{64}$/.test(ref.txid) || staged.has(ref.txid) || !/^[0-9a-f]{64}$/.test(ref.sha256)
          || !Number.isSafeInteger(ref.bytes) || ref.bytes < 2) { return invalid(); }
        if (ref.source) {
          if (ref.file || !/^[0-9a-f]{64}$/.test(ref.source) || typeof ref.sourceFile !== 'string'
            || !new RegExp('^rbf-generation-' + ref.source + '-[0-9a-f-]{36}/snapshot\\.json$').test(ref.sourceFile)
            || !Number.isSafeInteger(ref.sourceBytes) || ref.sourceBytes! < ref.bytes || ref.sourceBytes! > 512 * 1024 * 1024) { return invalid(); }
          let source = sources.get(ref.source);
          if (!source) {
            const backing = await RbfRawBackingCandidate.open(join(this.root, ref.sourceFile), network, ref.sourceBytes!);
            const description = backing.sourceDescriptor();
            if (description.sourceSha256 !== ref.source || description.sourceBytes !== ref.sourceBytes) { await backing.close(); return invalid(); }
            const closure = backing.takeClosure();
            source = { backing, inputs: new Map(closure.internalProjection.txs.map(([id, input]) => [id, input])), file: ref.sourceFile };
            sources.set(ref.source, source);
          }
          if (source.file !== ref.sourceFile || source.backing.sourceDescriptor().sourceBytes !== ref.sourceBytes) { return invalid(); }
          const range = source.backing.rangeReference(ref.txid), input = source.inputs.get(ref.txid);
          if (!range || !input || range.bytes !== ref.bytes || range.sha256 !== ref.sha256) { return invalid(); }
          inputs.push(input); staged.set(ref.txid, { ...ref, backing: source.backing });
        } else {
          if (!ref.file || ref.sourceFile || ref.sourceBytes || ref.bytes > RBF_SNAPSHOT_MAX_BYTES) { return invalid(); }
          const record: RecordBody = { ...ref };
          // Read below. The place in both lists is taken here, so their order is that of the index.
          segments.push({ record, index: inputs.push(undefined as unknown as RbfMetadataInput) - 1 }); staged.set(ref.txid, record);
        }
      }
      await this.readSegments(segments, network, inputs, stopped);
      this.records = staged;
      for (const record of staged.values()) {
        if (record.file && record.verifiedIdentity) { this.ownedSegments.set(record.file, record.verifiedIdentity); }
      }
      for (const source of sources.values()) { this.backings.add(source.backing); }
      return inputs;
    } catch (e) {
      await Promise.all([...sources.values()].map(source => source.backing.close()));
      throw e;
    }
  }

  /**
   * One small file per replaced transaction, tens of thousands of them. One after another they took
   * ten minutes from a busy spinning disk. Two at a time leave half of the process's four file
   * workers to the server, which is answering by then; a large body has the memory to itself.
   * @asyncUnsafe a failed read refuses the history, and the caller handles that.
   */
  private async readSegments(segments: { record: RecordBody; index: number }[], network: string, inputs: RbfMetadataInput[], stopped: () => boolean): Promise<void> {
    const small = segments.filter(({ record }) => record.bytes <= RBF_SMALL_SEGMENT_BYTES), large = segments.filter(({ record }) => record.bytes > RBF_SMALL_SEGMENT_BYTES);
    // One unusable file refuses the history. The others are still read, so that the log can say how many there are.
    const unusable: string[] = []; let refused: unknown;
    for (const [queue, readers] of [[small, RBF_SEGMENT_READERS], [large, 1]] as const) {
      let next = 0;
      /** @asyncUnsafe settled together below. */
      const reader = async (): Promise<void> => {
        while (next < queue.length) {
          if (stopped()) { throw new RbfSnapshotError('snapshot-read-failed'); }
          const { record, index } = queue[next++];
          try { inputs[index] = await this.readSegmentInput(record, network); }
          catch (e) { refused ??= e; unusable.push(record.file ?? record.txid); }
        }
      };
      // Every reader has closed its file before a failure is passed on.
      const ended = await Promise.allSettled(Array.from({ length: Math.min(readers, queue.length) }, () => reader()));
      for (const end of ended) { if (end.status === 'rejected') { throw end.reason; } }
    }
    if (unusable.length) {
      logger.err(`${unusable.length} of ${segments.length} saved replaced transactions are damaged or unreadable: ${unusable.slice(0, 5).join(', ')}`);
      throw refused;
    }
  }

  /** @asyncUnsafe rejections propagate to the reader above. */
  private async readSegmentInput(record: RecordBody, network: string): Promise<RbfMetadataInput> {
    const self = this;
    const wrapped = async function* (): AsyncIterable<Buffer> {
      yield Buffer.from('{"network":' + JSON.stringify(network) + ',"rbfCacheSchemaVersion":1,"rbf":{"txs":[[' + JSON.stringify(record.txid) + ',');
      yield* self.readSegment(record);
      yield Buffer.from(']],"trees":[],"expiring":[]}}');
    };
    const scanned = await scanRbfCompactClosure(wrapped(), network);
    if (scanned.raw.bodies[0]?.sha256 !== record.sha256) { return invalid(); }
    return scanned.internalProjection.txs[0][1];
  }

  /** @asyncUnsafe Only a canonical plain existing cache directory is accepted; no alias or new transport. */
  async configure(root: string): Promise<void> {
    const path = resolve(root), stat = await fs.promises.lstat(path), real = await fs.promises.realpath(path);
    if (!stat.isDirectory() || stat.isSymbolicLink() || (process.platform === 'win32' ? real.toLowerCase() !== path.toLowerCase() : real !== path)) { return invalid(); }
    if (this.root && this.root !== path) { return invalid(); }
    this.root = path;
  }

  /**
   * Writes these bodies as they are now and gives their references, whatever happens to them meanwhile.
   * The caller must not have awaited since it read what belongs to them.
   * @asyncUnsafe Fails like flush(), and while the store is busy.
   */
  async persist(ids: Iterable<string>): Promise<RbfBodyReference[]> {
    if (this.writing) { throw later('Another RBF write job is running'); }
    const records = Array.from(ids, txid => this.records.get(txid) ?? invalid());
    // Takes its batch before the first await. From then on a body keeps its bytes until they are written.
    await this.flush();
    return records.map(record => this.reference(record));
  }

  get busy(): boolean { return !!this.writing; }
  /** Until the running write job ends. Another may have started by then, see busy. @asyncSafe */
  async settled(): Promise<void> { await this.writing?.catch(() => undefined); }

  /** One write job; new batches remain within the same 32MiB pending budget, never an unbounded queue.
   * @asyncUnsafe When the disk refuses for now, the bodies stay in memory and the next flush writes them again.
   * Every other failed write remains sticky and prevents new body admission/publication.
   */
  flush(): Promise<void> {
    if (this.failure) { return Promise.reject(this.failure); }
    if (!this.root) { return Promise.resolve(); }
    // A job already running took its batch earlier; write what was captured since before resolving.
    if (this.writing) { return this.writing.then(() => this.flush()); }
    const job = this.writePending();
    this.writing = job.catch(e => { this.fail(e); throw e; })
      .finally(() => { this.writing = undefined; });
    return this.writing;
  }

  private fail(e: unknown): void {
    if (isTransientDiskError(e)) { return; }
    this.failure = e; this.accepting = false;
  }

  /** @asyncUnsafe Takes the body of a suspect segment back into memory, verified, to be written under a new name. */
  private async recall(file: string): Promise<void> {
    const record = [...this.records.values()].find(candidate => candidate.file === file);
    if (record) {
      const bytes: Buffer[] = [];
      for await (const chunk of this.readSegment({ ...record })) { bytes.push(chunk); }
      if (this.records.get(record.txid) === record) {
        if (this.pendingBytes + record.bytes > RBF_SNAPSHOT_MAX_BYTES) { throw later('No memory to write an RBF segment again yet'); }
        record.chunks = [Buffer.concat(bytes).toString('utf8')]; record.file = undefined; this.pendingBytes += record.bytes;
      }
    }
    // The file itself stays an owned segment for maintainSegments().
    this.suspect.delete(file); this.abandoned.add(file);
  }

  /** @asyncUnsafe Writes only exclusive complete segments; no existing file is replaced. */
  private async writePending(): Promise<void> {
    await this.writeBatch();
    // One at a time, after what was waiting, so that memory has room for it.
    let unreadable: unknown;
    for (const [file, tries] of [...this.suspect]) {
      try { await this.recall(file); }
      catch (e) {
        if (!isTransientDiskError(e)) { throw e; }
        // Its content is lost by now. History must say so instead of trying forever.
        // Too many open files or too little memory say nothing about it, so only a failed transfer counts.
        const failed = tries + ((e as NodeJS.ErrnoException).code === 'EIO' ? 1 : 0);
        if (failed >= RBF_RECALL_TRIES) { throw new RbfSnapshotError('snapshot-read-failed'); }
        this.suspect.set(file, failed); unreadable ??= e;
        continue;
      }
      await this.writeBatch();
    }
    if (unreadable) { throw unreadable; }
  }

  /** @asyncUnsafe The caller owns failure. */
  private async writeBatch(): Promise<void> {
    const batch = [...this.records.values()].filter(record => !!record.chunks);
    for (const record of batch) { record.writing = true; }
    // Each segment keeps its own write and read-back. It is synced later, by syncSegments().
    try { for (let start = 0; start < batch.length; start += RBF_BODY_WRITE_GROUP) {
      const results = await Promise.allSettled(batch.slice(start, start + RBF_BODY_WRITE_GROUP).map(record => this.writeSegment(record)));
      const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason] : []);
      // A final failure decides, also beside one that only asks for another try.
      if (failures.length) { throw failures.find(failure => !isTransientDiskError(failure)) ?? failures[0]; }
    } } finally {
      for (const record of batch) {
        record.writing = false;
        this.releaseEncoded(record);
      }
    }
  }

  /**
   * Puts the segments an index is about to point to on the disk, before it points to them.
   *
   * A restart reads only segments named by a published index, so a sync protects nothing
   * before that moment. Syncing every segment as it was written cost one disk commit per
   * replacement and, on a busy disk, held the mempool poll for half an hour. By now the
   * system has written most of them on its own. They go one at a time, because a slow sync
   * occupies one of the few file workers the whole process shares.
   *
   * @asyncUnsafe Nothing is published over a failure. When the disk refused for now, the next
   * flush writes the segment again under a new name; every other failure is final.
   */
  async syncSegments(references: Iterable<RbfBodyReference>): Promise<void> {
    if (this.failure) { throw this.failure; }
    let refused: unknown;
    try {
      for (const { file } of references) {
        if (!file || !this.unsynced.has(file)) { continue; }
        if (this.suspect.has(file) || this.abandoned.has(file)) { throw later('RBF segment must be written again before an index names it'); }
        const handle = await fs.promises.open(join(this.root!, file), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
        try { await handle.sync(); }
        catch (primary) {
          this.suspect.set(file, 0);
          try { await handle.close(); }
          catch (cleanup) { throw new RbfBodyCleanupError(primary, cleanup); }
          if (!isTransientDiskError(primary)) { throw primary; }
          // Find every segment to write again now, not one per save.
          refused ??= primary;
          continue;
        }
        await handle.close();
        this.unsynced.delete(file);
      }
      if (refused) { throw refused; }
    } catch (e) { this.fail(e); throw e; }
  }

  /** @asyncUnsafe The caller owns failure and releases the encoded bytes. */
  private async writeSegment(record: RecordBody): Promise<void> {
    {
      if (!record.chunks) { return; }
      if (this.ownedSegments.size >= 100_000) { throw new RbfSnapshotError('snapshot-oversize'); }
      const chunks = record.chunks, file = 'rbf-body-' + record.sha256 + '-' + randomUUID() + '.json';
      let handle: FileHandle | undefined;
      try {
        handle = await fs.promises.open(join(this.root!, file), 'wx', 0o600);
        for (const text of chunks) {
          const bytes = Buffer.from(text); let offset = 0;
          while (offset < bytes.length) {
            const result = await handle.write(bytes, offset, bytes.length - offset);
            if (!result.bytesWritten) { throw new RbfSnapshotError('snapshot-read-failed'); }
            offset += result.bytesWritten;
          }
        }
        await handle.close(); handle = undefined;
        await fs.promises.chmod(join(this.root!, file), 0o444);
        for await (const _ of this.readSegment({ ...record, file })) { /* Verify independently before publishing reference. */ }
        const identity = await fs.promises.lstat(join(this.root!, file), { bigint: true });
        // No await between publishing the reference and releasing retained encoded bytes.
        record.file = file;
        this.unsynced.add(file);
        this.ownedSegments.set(file, identity);
      } catch (primary) {
        if (handle) {
          try { await handle.close(); }
          catch (cleanup) { throw new RbfBodyCleanupError(primary, cleanup); }
        }
        // Its name was never published. Left behind, every retry on a full disk would take more of it.
        await fs.promises.unlink(join(this.root!, file)).catch(() => undefined);
        throw primary;
      }
    }
  }

  /** @asyncUnsafe Exact complete raw JSON; a failing/aborted sink must not finalize a partial response. */
  async *body(txid: string, signal?: AbortSignal): AsyncIterable<Buffer> {
    cancelled(signal);
    if (!this.accepting || this.failure) { throw new RbfSnapshotError('snapshot-restore-failed'); }
    if (this.owners.size >= 2) { throw new Error('RBF body read admission busy'); }
    const record = this.records.get(txid); if (!record) { return invalid(); }
    let settle!: () => void; const owner = new Promise<void>(resolve => { settle = resolve; }); this.owners.add(owner);
    let memoryOwner = false;
    let responseOwner = 0;
    try {
      const live = record.live?.deref();
      if (live) {
        // The old fullbody cache shared this object with the live mempool. Capture synchronously
        // before any backpressure await, preserving every dynamic/unknown DTO field consistently.
        let captured: ReturnType<typeof captureHistoryJson>;
        try { captured = captureHistoryJson(live, RBF_SNAPSHOT_MAX_BYTES - this.responseBytes); }
        catch { throw new RbfSnapshotError('snapshot-oversize'); }
        responseOwner = captured.bytes; this.responseBytes += responseOwner;
        for (const text of captured.chunks) { cancelled(signal); yield Buffer.from(text); }
        cancelled(signal); return;
      }
      if (record.backing) { yield* record.backing.body(txid, signal); return; }
      const digest = createHash('sha256'); let count = 0;
      if (!record.file && record.chunks) {
        const captured = record.chunks;
        memoryOwner = true; record.memoryReaders = (record.memoryReaders || 0) + 1;
        for (const text of captured) { cancelled(signal); const chunk = Buffer.from(text); digest.update(chunk); count += chunk.length; yield chunk; }
      } else {
        yield* this.readSegment(record, signal); return;
      }
      cancelled(signal);
      if (count !== record.bytes || digest.digest('hex') !== record.sha256) { throw new RbfSnapshotError('snapshot-changed'); }
    } finally {
      this.responseBytes -= responseOwner;
      if (memoryOwner) { record.memoryReaders!--; this.releaseEncoded(record); }
      this.owners.delete(owner); settle();
    }
  }

  /** @asyncUnsafe Independently verifies complete bytes and both FD/path identities before completion. */
  private async *readSegment(record: RbfBodyReference, signal?: AbortSignal): AsyncIterable<Buffer> {
    if (!record.file || !this.root || !/^rbf-body-[0-9a-f]{64}-[0-9a-f-]{36}\.json$/.test(record.file)) { return invalid(); }
    const path = join(this.root, record.file), named = await fs.promises.lstat(path, { bigint: true });
    if (!named.isFile() || named.isSymbolicLink()) { return invalid(); }
    const handle = await fs.promises.open(path, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
    try {
      const before = await handle.stat({ bigint: true });
      if (!before.isFile() || !same(named, before) || before.size !== BigInt(record.bytes)) { throw new RbfSnapshotError('snapshot-changed'); }
      const digest = createHash('sha256'); let count = 0;
      while (count < record.bytes) {
        cancelled(signal); const buffer = Buffer.allocUnsafe(Math.min(65536, record.bytes - count));
        const result = await handle.read(buffer, 0, buffer.length, count);
        if (!result.bytesRead) { throw new RbfSnapshotError('snapshot-changed'); }
        const chunk = buffer.subarray(0, result.bytesRead); digest.update(chunk); count += chunk.length; yield chunk;
      }
      cancelled(signal);
      if (digest.digest('hex') !== record.sha256 || !same(before, await handle.stat({ bigint: true }))
        || !same(before, await fs.promises.lstat(path, { bigint: true }))) { throw new RbfSnapshotError('snapshot-changed'); }
      (record as RecordBody).verifiedIdentity = before;
    } finally { await handle.close(); }
  }

  /** Fullbody JSON for optional Redis serialization, never the compact projection.
   * @asyncUnsafe A per-record bounded string is required by Redis SET; source data remains retained on failure.
   */
  async json(txid: string): Promise<string> {
    const record = this.records.get(txid); if (!record || record.bytes > RBF_SNAPSHOT_MAX_BYTES) { throw new RbfSnapshotError('snapshot-oversize'); }
    const chunks: Buffer[] = []; for await (const chunk of this.body(txid)) { chunks.push(chunk); }
    return Buffer.concat(chunks).toString('utf8');
  }

  /** Synchronous legacy diagnostic only; runtime persistence uses references, not this fullbody aggregate. */
  memoryValue(txid: string): unknown {
    const record = this.records.get(txid); if (!record?.chunks) { throw new RbfSnapshotError('snapshot-restore-failed'); }
    return JSON.parse(record.chunks.join(''));
  }

  /** @asyncUnsafe Fence admissions; wait actual reads/writes/backing descriptor exits without forcing busy closure. */
  async close(): Promise<void> {
    this.accepting = false;
    await Promise.all([...this.owners]);
    if (this.writing) { await this.writing; }
    await Promise.all([...this.backings].map(backing => backing.close()));
    if (this.failure) { throw this.failure; }
  }
}
