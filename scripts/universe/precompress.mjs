#!/usr/bin/env node
/**
 * Writes a finished compressed copy beside every hash-named text file of a build.
 *
 * The public server compressed these files again for every reader, also when it
 * had them in its cache, because the gateway only ever sent them plain. A file
 * with a hash in its name never changes, so one compression at build time is
 * enough, and it can afford the strongest level. The gateway picks the copy a
 * reader accepts (`encodedCopy` in gateway.mjs) and falls back to the plain
 * file, so a build without copies is served as before.
 *
 * Usage: precompress.mjs <build directory>
 */
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const COMPRESSIBLE = /\.[0-9a-f]{16,}\.(?:js|css|svg)$/i;
/** Below this an answer fits one network packet and a copy gains nothing. */
const MIN_BYTES = 1_400;

const ENCODERS = {
  '.br': (body) => promisify(brotliCompress)(body, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
    },
  }),
  '.gz': (body) => promisify(gzip)(body, { level: constants.Z_BEST_COMPRESSION }),
};

export async function precompress(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && COMPRESSIBLE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
  const total = { files: 0, plain: 0, '.br': 0, '.gz': 0 };

  const compressOne = async (file) => {
    const body = await readFile(file);
    if (body.length < MIN_BYTES) return;
    total.files += 1;
    total.plain += body.length;
    for (const [suffix, encode] of Object.entries(ENCODERS)) {
      const encoded = await encode(body);
      if (encoded.length >= body.length) continue;
      // Renamed into place, so an interrupted run leaves no half copy that
      // the gateway would serve.
      await writeFile(`${file}${suffix}.partial`, encoded);
      await rename(`${file}${suffix}.partial`, `${file}${suffix}`);
      total[suffix] += encoded.length;
    }
  };

  // zlib works on four threads by default; more files at once only hold memory.
  const queue = [...files];
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    for (let file = queue.pop(); file; file = queue.pop()) await compressOne(file);
  }));
  return total;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2];
  if (!root) {
    console.error('usage: precompress.mjs <build directory>');
    process.exit(2);
  }
  const total = await precompress(root);
  if (!total.files) {
    console.error(`precompress: no hash-named text files under ${root}`);
    process.exit(1);
  }
  console.log(`precompress: ${total.files} files, ${total.plain} bytes, br ${total['.br']}, gzip ${total['.gz']}`);
}
