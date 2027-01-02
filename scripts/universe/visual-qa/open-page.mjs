/**
 * Opens an address and returns once its document is read, as
 * `goto(url, { waitUntil: 'domcontentloaded' })` does.
 *
 * In Firefox `goto` itself sometimes never returns. The page is there and
 * complete, but the new tab's empty first page reported its own load just after
 * `goto` began. Nothing else that waits in that tab returns either. So this lets
 * the empty page finish first. Where that was not enough, it gives the tab up a
 * few seconds after the page was read, not when all its time is over.
 *
 * It ends with a TimeoutError like `goto`. Callers then try once more in a new tab.
 */
import { errors } from 'playwright';

const LOOK_EVERY_MS = 50;
/** How long `goto` may take to return once the page itself says that it is read. */
export const LOST_AFTER_MS = 5_000;

/**
 * Runs in the page: is this another document than `before`, and has its
 * DOMContentLoaded passed? The browser's own error page does not count.
 */
const isRead = (before) => performance.timeOrigin !== before
  && /^https?:/.test(document.documentURI)
  && performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd > 0;

/** A page that sends the visitor on to another address starts again. */
const MOVED_ON = /context was destroyed|because of a navigation|interrupted by another navigation/;

export async function gotoRead(page, url, timeout) {
  const deadline = Date.now() + timeout;
  /** A page that is stuck answers nothing, so nothing here waits for it longer than `timeout`. */
  const ask = (question, about) => {
    let timer;
    return Promise.race([
      page.evaluate(question, about),
      new Promise((done) => { timer = setTimeout(done, Math.max(0, deadline - Date.now())); }),
    ]).finally(() => clearTimeout(timer));
  };
  await page.waitForLoadState('load', { timeout });
  const before = await ask(() => performance.timeOrigin);
  let failed, returned = false, readAt;
  page.goto(url, { waitUntil: 'commit', timeout }).then(() => { returned = true; }, (error) => { failed = error; });
  while (Date.now() < deadline) {
    if (MOVED_ON.test(String(failed))) returned = true;
    else if (failed) throw failed;
    const read = await ask(isRead, before).catch((error) => {
      if (MOVED_ON.test(String(error))) return false;
      throw error;
    });
    if (read && returned) return;
    if (read) readAt ??= Date.now();
    if (Date.now() - readAt > LOST_AFTER_MS) throw new errors.TimeoutError(`${url} was read, but the browser driver never noticed`);
    await new Promise((done) => setTimeout(done, LOOK_EVERY_MS));
  }
  throw new errors.TimeoutError(`${url} was not read within ${timeout} ms`);
}
