#!/usr/bin/env node
/**
 * Reads files into memory before a restart, so that the restart does not wait
 * for a busy disk. It only reads: slowly, one file at a time, in the order the
 * files were created, and it stops when the disk pressure rises.
 *
 *   node scripts/universe/prewarm.mjs --files-per-second=150 --max-rise=3 <folder> [...]
 *   node scripts/universe/prewarm.mjs --check <folder> [...]
 *
 * --check reads no contents and says how much of the folders is in memory now.
 * Memory that runs short pushes files out again, so check right before the switch.
 * Exit codes: 0 done, 2 wrong use, 3 stopped because of the pressure, 4 --check cannot tell.
 */
import { open, readdir, lstat, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PAGE = 4096;
const run = promisify(execFile);
const pause = ms => new Promise(done => setTimeout(done, ms));

/** Full IO pressure over 300 s, or null where the kernel does not say. */
export async function readPressure(path = '/proc/pressure/io') {
  try {
    const value = Number(/^full .*avg300=([\d.]+)/m.exec(await readFile(path, 'utf8'))?.[1]);
    return Number.isFinite(value) ? value : null;
  } catch { return null; }
}

/** Regular files only: a link could lead out of the folder. */
export async function listFiles(folders) {
  const files = [];
  const visit = async folder => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) { await visit(path); continue; }
      if (!entry.isFile()) continue;
      // The running backend replaces files meanwhile. One that has gone is not needed any more.
      try { const { ino, size } = await lstat(path); files.push({ path, ino, size }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  };
  for (const folder of folders) await visit(folder);
  return files.sort((a, b) => a.ino - b.ino);
}

export async function prewarm(files, { filesPerSecond, maxRise, pressure = readPressure, wait = pause, checkEvery = 100 }) {
  const start = await pressure();
  if (start === null) return { status: 'no-pressure-reading', files: 0, bytes: 0 };
  const buffer = Buffer.alloc(1024 * 1024); const began = Date.now(); let bytes = 0; let count = 0; let gone = 0;
  for (const { path } of files) {
    if (count % checkEvery === 0 && count) {
      const now = await pressure();
      if (now === null || now > start + maxRise) return { status: 'stopped', files: count, bytes, gone, start, now };
    }
    let handle;
    try {
      handle = await open(path, 'r');
      for (;;) { const { bytesRead } = await handle.read(buffer, 0, buffer.length); if (!bytesRead) break; bytes += bytesRead; }
    } catch (e) { if (e.code !== 'ENOENT') throw e; gone++; } finally { await handle?.close(); }
    count++;
    const ahead = count * 1000 / filesPerSecond - (Date.now() - began);
    if (ahead > 0) await wait(ahead);
  }
  return { status: 'done', files: count, bytes, gone, start, now: await pressure() };
}

/** Bytes of these files that are in memory now, as fincore of util-linux counts them. Null where it is not installed. */
export async function resident(files) {
  let held = 0;
  for (let i = 0; i < files.length; i += 500) {
    const paths = files.slice(i, i + 500).map(file => file.path);
    // fincore reports a file that has just gone and still answers for the others.
    const answer = await run('fincore', ['--bytes', '--noheadings', '--output', 'RES', '--', ...paths], { maxBuffer: 1 << 24 }).catch(e => e);
    if (answer.code === 'ENOENT') return null;
    for (const line of answer.stdout.split('\n')) if (line.trim()) held += Number(line);
  }
  return held;
}

async function main(args) {
  const folders = args.filter(arg => !arg.startsWith('--')); const check = args.includes('--check');
  const number = name => Number(args.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1]);
  const filesPerSecond = number('files-per-second'); const maxRise = number('max-rise');
  if (!folders.length || (!check && !(filesPerSecond > 0 && maxRise > 0))) { console.error('Usage: prewarm.mjs --files-per-second=N --max-rise=N <folder> [...] | --check <folder> [...]'); return 2; }
  const files = await listFiles(folders); const size = files.reduce((sum, file) => sum + file.size, 0);
  if (!check) {
    const result = await prewarm(files, { filesPerSecond, maxRise }); console.log(JSON.stringify(result));
    if (result.status !== 'done') return 3;
  }
  // Memory holds whole pages. Compared with plain sizes, many small files would hide that others are missing.
  const pages = files.reduce((sum, file) => sum + Math.ceil(file.size / PAGE) * PAGE, 0); const held = await resident(files);
  if (held === null) {
    // The reading above has succeeded all the same. Only the question what is in memory stays open.
    console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB, in memory: unknown, fincore (package util-linux-extra) is not installed`);
    return check ? 4 : 0;
  }
  console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB, in memory: ${pages ? (Math.floor(held / pages * 1000) / 10).toFixed(1) : '100.0'}%`);
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
