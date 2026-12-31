import { readdirSync, readFileSync } from 'node:fs';

/** Longest one page may take. Two slow navigations and every turn fit in it. */
export const CASE_LIMIT_MS = 5 * 60_000;

/** The process groups led by this process's own children: Playwright gives every browser one. */
function ownGroups() {
  let pids;
  try {
    pids = readdirSync('/proc').filter((name) => /^\d+$/.test(name));
  } catch {
    return []; // Not Linux: closing the browser is all there is.
  }
  return pids.filter((pid) => {
    try {
      // The name in parentheses may hold spaces, so read what follows it.
      const [, parent, group] = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').pop().split(' ');
      return Number(parent) === process.pid && group === pid;
    } catch {
      return false; // It ended while being read.
    }
  }).map(Number);
}

/**
 * Starts a browser that can always be ended.
 *
 * A page whose engine locked up answers nothing, and reading a page has no time
 * limit of its own. Closing such a browser does not return either, and leaves
 * the page's process running: one held a runner and five cores for 75 minutes.
 * Ending the process group works every time, and every call still waiting on the
 * browser then fails as a lost browser.
 */
export async function startBrowser(launch) {
  const before = new Set(ownGroups());
  const browser = await launch();
  const groups = ownGroups().filter((group) => !before.has(group));
  const end = async () => {
    const closing = browser.close().catch(() => undefined);
    let timer;
    await Promise.race([closing, new Promise((done) => { timer = setTimeout(done, 15_000); })]);
    clearTimeout(timer);
    kill();
  };
  const kill = () => {
    for (const group of groups) {
      try {
        process.kill(-group, 'SIGKILL');
      } catch { /* It had already ended. */ }
    }
  };
  return { browser, end, kill };
}

/** Kills the browser when a page takes longer than the limit. Returns how to stop watching. */
export function watchCase({ scope, engine, kill, limit = CASE_LIMIT_MS }) {
  const timer = setTimeout(() => {
    console.log(`[${engine}] ${scope} gave no answer for ${Math.round(limit / 1000)} s; ending this browser`);
    kill();
  }, limit);
  return () => clearTimeout(timer);
}
