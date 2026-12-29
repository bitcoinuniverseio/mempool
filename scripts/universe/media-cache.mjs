/**
 * Artwork cache for the gateway.
 *
 * Artwork is named by its content, so one good read is good forever: it is
 * written to disk and served from there across restarts. A page of forty covers
 * used to send forty reads to a hub that answers cold bursts with 503; now each
 * piece is read once, a few at a time, from our own node with the hub as backup.
 *
 * `?w=` asks for a smaller copy, so a 48 px tile does not download a 600 KB
 * original. Without `sharp` the original is served and nothing else changes.
 */
import { createHash } from 'node:crypto';
import { fork } from 'node:child_process';
import { mkdirSync, promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MEDIA_WIDTHS = [240, 480, 960];
const SHRINKABLE = /^image\/(?:png|jpe?g|webp|gif|avif)\b/i;
const BODY_MAX = 24 * 1024 * 1024;
const ABSENT_MS = 10 * 60_000;
const WARM_RETRY_MS = 60_000;
const WARM_RETRY_MAX_MS = 6 * 60 * 60_000;

/** A width we make copies at: the smallest that covers the one asked for. */
export function mediaWidthFor(value) {
  const width = Number(value);
  if (!Number.isInteger(width) || width < 1) return null;
  return MEDIA_WIDTHS.find((size) => size >= width) || null;
}

function failure(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/** The `w` of a request, as a width we make copies at. */
export function requestedWidth(url) {
  const match = /[?&]w=(\d{1,4})(?:&|$)/.exec(url || '');
  return match ? mediaWidthFor(match[1]) : null;
}

/** Runs at most `limit` jobs at once; people go before warm-up reads, which never take every place. */
export function createQueue(limit) {
  const idleLimit = Math.max(1, Math.ceil(limit * 0.6));
  let running = 0;
  let idling = 0;
  const urgent = [];
  const idle = [];
  const next = () => {
    if (running >= limit) return;
    const warm = !urgent.length;
    if (warm && idling >= idleLimit) return;
    const job = warm ? idle.shift() : urgent.shift();
    if (!job) return;
    running++;
    if (warm) idling++;
    Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(() => { running--; if (warm) idling--; next(); });
  };
  return {
    add(run, background = false) {
      return new Promise((resolve, reject) => {
        (background ? idle : urgent).push({ run, resolve, reject });
        next();
      });
    },
    get waiting() { return urgent.length + idle.length; },
  };
}

/** Shrinks artwork in a child process that is restarted when it dies. */
export function createShrinker(sharpPath, { timeoutMs = 15_000, log = () => {} } = {}) {
  if (!sharpPath) return null;
  let child = null;
  let failures = 0;
  let nextId = 1;
  const pending = new Map();
  const settleAll = (error) => {
    for (const job of pending.values()) { clearTimeout(job.timer); job.reject(error); }
    pending.clear();
  };
  const start = () => {
    if (child || failures >= 5) return child;
    const started = fork(join(dirname(fileURLToPath(import.meta.url)), 'media-worker.mjs'), [], {
      serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { UNIVERSE_GATEWAY_SHARP: sharpPath, PATH: process.env.PATH || '' },
    });
    child = started;
    started.on('message', (message) => {
      if (message.ready) { failures = 0; return; }
      const job = pending.get(message.id);
      if (!job) return;
      pending.delete(message.id);
      clearTimeout(job.timer);
      if (message.error) job.reject(new Error(message.error)); else job.resolve(Buffer.from(message.body));
    });
    const gone = (reason) => {
      if (child !== started) return;
      child = null;
      failures++;
      if (failures === 5) log(`Artwork is served at full size: the image worker keeps failing (${reason}).`);
      settleAll(new Error('image worker stopped'));
    };
    started.on('error', (error) => gone(error.message));
    started.on('exit', (code, signal) => gone(signal || code));
    started.unref();
    started.channel?.unref();
    return child;
  };
  return {
    shrink(body, width) {
      return new Promise((resolve, reject) => {
        const worker = start();
        if (!worker) { reject(new Error('image worker unavailable')); return; }
        const id = nextId++;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('image worker timed out')); worker.kill('SIGKILL'); }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        worker.send({ id, body, width }, (error) => {
          if (error && pending.delete(id)) { clearTimeout(timer); reject(error); }
        });
      });
    },
    stop() { child?.kill(); },
  };
}

/**
 * @param dir       where artwork is kept; without one only memory is used
 * @param shrinker  from createShrinker, or null
 */
export function createMediaCache({ dir = null, shrinker = null, memoryBytes = 96 * 1024 * 1024, diskBytes = 20 * 1024 ** 3, readsAtOnce = 10, now = Date.now } = {}) {
  const memory = new Map();
  let memoryUsed = 0;
  const flights = new Map();
  const missing = new Map();
  const reads = createQueue(readsAtOnce);
  const shrinks = createQueue(2);
  if (dir) {
    try { mkdirSync(dir, { recursive: true }); } catch { dir = null; }
  }

  const fileFor = (key) => {
    const hash = createHash('sha256').update(key).digest('hex');
    return join(dir, hash.slice(0, 2), hash.slice(2));
  };

  function remember(key, entry) {
    const old = memory.get(key);
    if (old) memoryUsed -= old.body.length;
    memory.delete(key);
    memory.set(key, entry);
    memoryUsed += entry.body.length;
    while (memoryUsed > memoryBytes && memory.size > 1) {
      const [oldKey, first] = memory.entries().next().value;
      memory.delete(oldKey);
      memoryUsed -= first.body.length;
    }
  }

  /** A file is one line of JSON, then the bytes. The length guards against a torn write. */
  async function readDisk(key) {
    if (!dir) return null;
    try {
      const raw = await fs.readFile(fileFor(key));
      const end = raw.indexOf(10);
      const head = JSON.parse(raw.subarray(0, end).toString('utf8'));
      const body = raw.subarray(end + 1);
      if (body.length !== head.length || typeof head.type !== 'string') return null;
      return { type: head.type, body };
    } catch {
      return null;
    }
  }

  async function writeDisk(key, entry) {
    if (!dir) return;
    const file = fileFor(key);
    const temporary = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    try {
      await fs.mkdir(dirname(file), { recursive: true });
      await fs.writeFile(temporary, Buffer.concat([Buffer.from(`${JSON.stringify({ type: entry.type, length: entry.body.length })}\n`), entry.body]));
      await fs.rename(temporary, file);
    } catch {
      fs.unlink(temporary).catch(() => {});
    }
  }

  async function known(key) {
    const hit = memory.get(key);
    if (hit) {
      memory.delete(key);
      memory.set(key, hit);
      return hit;
    }
    const stored = await readDisk(key);
    if (stored) remember(key, stored);
    return stored;
  }

  /** One flight per key, however many people ask. */
  function once(key, work) {
    let flight = flights.get(key);
    if (!flight) {
      flight = work().finally(() => flights.delete(key));
      flights.set(key, flight);
    }
    return flight;
  }

  async function original(key, load, background) {
    const hit = await known(key);
    if (hit) return hit;
    const miss = missing.get(key);
    if (miss && (background ? miss.warmAfter : miss.until) > now()) throw failure(miss.status, 'missing');
    // A person never waits for a warm-up read that is still in the queue, so
    // the two have their own flights. A warm-up read joins a person's.
    const flight = background && !flights.has(key) ? `${key} warm` : key;
    return once(flight, () => reads.add(async () => {
      if (background) {
        const read = await known(key);
        if (read) return read;
      }
      try {
        const found = await load();
        if (!found?.body?.length || found.body.length > BODY_MAX) throw failure(404, 'empty or oversized');
        const entry = { type: found.type || 'application/octet-stream', body: found.body };
        remember(key, entry);
        await writeDisk(key, entry);
        missing.delete(key);
        return entry;
      } catch (error) {
        // For a person, absent art is asked for again in ten minutes, a busy
        // source in one second. Warm-up waits twice as long after each failure:
        // nobody is looking, and the source has more urgent reads to answer.
        const absent = error?.status === 404;
        const failures = (missing.get(key)?.failures || 0) + (error?.deferred ? 0 : 1);
        const wait = Math.min((absent ? ABSENT_MS : WARM_RETRY_MS) * 2 ** Math.max(0, failures - 1), WARM_RETRY_MAX_MS);
        // A warm-up read that was refused says nothing to a person who asks now.
        const until = absent ? now() + ABSENT_MS : background ? missing.get(key)?.until || 0 : now() + 1_000;
        missing.delete(key);
        missing.set(key, { status: absent ? 404 : 502, failures, until, warmAfter: now() + wait });
        while (missing.size > 5000) missing.delete(missing.keys().next().value);
        throw error;
      }
    }, background));
  }

  /** The artwork, at most `width` wide when it can be shrunk. */
  async function get(key, load, { width = null, background = false } = {}) {
    if (!width || !shrinker) return original(key, load, background);
    const small = `${key}@${width}`;
    const hit = await known(small);
    if (hit) return hit;
    const full = await original(key, load, background);
    if (!SHRINKABLE.test(full.type) || full.body.length < 12 * 1024) return full;
    return once(small, () => shrinks.add(async () => {
      let entry = full;
      try {
        const body = await shrinker.shrink(full.body, width);
        if (body.length < full.body.length) entry = { type: 'image/webp', body };
      } catch {
        // Not decodable here: the original is still the right answer, just not kept as the small one.
        return full;
      }
      remember(small, entry);
      await writeDisk(small, entry);
      return entry;
    }, background));
  }

  /** Keeps the folder under its limit, dropping what was written longest ago. */
  async function trim() {
    if (!dir) return 0;
    const files = [];
    let total = 0;
    for (const shard of await fs.readdir(dir).catch(() => [])) {
      for (const name of await fs.readdir(join(dir, shard)).catch(() => [])) {
        const file = join(dir, shard, name);
        const info = await fs.stat(file).catch(() => null);
        if (!info) continue;
        files.push({ file, size: info.size, at: info.mtimeMs });
        total += info.size;
      }
    }
    if (total <= diskBytes) return total;
    files.sort((a, b) => a.at - b.at);
    for (const entry of files) {
      if (total <= diskBytes * 0.9) break;
      await fs.unlink(entry.file).catch(() => {});
      total -= entry.size;
    }
    return total;
  }

  return { get, trim, known, stats: () => ({ memory: memory.size, memoryUsed, waiting: reads.waiting }) };
}

/**
 * The first source to answer. The second starts when the first fails or takes
 * longer than `patienceMs`, so a slow node read never holds a picture up.
 * A failure marked `final` settles it: that source knows there is nothing.
 */
export function firstOf(sources, patienceMs = 1200) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let started = 0;
    let failed = 0;
    const errors = [];
    const timers = [];
    const start = () => {
      if (settled || started >= sources.length) return;
      const source = sources[started++];
      if (started < sources.length) timers.push(setTimeout(start, patienceMs));
      Promise.resolve().then(source).then((value) => {
        if (settled) return;
        settled = true;
        timers.forEach(clearTimeout);
        resolve(value);
      }, (error) => {
        errors.push(error);
        failed++;
        if (error?.final && !settled) {
          settled = true;
          timers.forEach(clearTimeout);
          reject(error);
        } else if (failed === sources.length && !settled) {
          settled = true;
          // Missing everywhere is missing; anything else may still succeed later.
          reject(errors.find((e) => e?.status !== 404) || errors[0]);
        } else if (failed === started) {
          start();
        }
      });
    };
    start();
  });
}
