/**
 * Waits until a page has drawn itself and stopped changing.
 *
 * Every page used to get the same 2.6 seconds. Most were done after one, and the
 * rest of it was spent looking at a finished page. This never waits longer than
 * those 2.6 seconds unless it is asked to, so a page that is still busy by then
 * is read exactly when it was read before.
 *
 * Still means all of this at once, for half a second: there is text in the page,
 * no placeholder, no open request, nothing added to or removed from the body, no
 * guide about to open, and a page that answers at once. A busy machine makes that
 * come later, never sooner.
 */
export const STILL_LIMIT_MS = 2_600;
/**
 * For Firefox, which runs beside other Firefoxes and gets less of the machine.
 * With the limit above it read two home pages before their collections were
 * drawn. A page that stands still is never waited for this long.
 */
export const STILL_LIMIT_SHARED_MS = 10_000;
const QUIET_MS = 500;
const LOOK_EVERY_MS = 100;
const SLOW_ANSWER_MS = 150;

/** Follows the page's requests. Call it before the page is opened. */
export function watchRequests(page) {
  const requests = { open: new Set(), changedAt: Date.now() };
  const ended = (request) => { requests.open.delete(request); requests.changedAt = Date.now(); };
  page.on('request', (request) => { requests.open.add(request); requests.changedAt = Date.now(); });
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
  return requests;
}

const followed = new WeakMap();

/**
 * For a tab that opens one page after the other: call it before each page. What
 * the page before left open is forgotten, because Chromium never reports its end.
 */
export function watchNextPage(page) {
  if (!followed.has(page)) followed.set(page, watchRequests(page));
  const requests = followed.get(page);
  requests.open.clear();
  return requests;
}

/** Runs in the page: is a whole page on screen whose body was left alone for `quiet`? */
function bodyIsStill(quiet) {
  if (!window.__changedAt) {
    window.__changedAt = performance.now();
    new MutationObserver(() => { window.__changedAt = performance.now(); })
      .observe(document.body, { childList: true, characterData: true, subtree: true });
  }
  if (performance.now() - window.__changedAt < quiet) return false;
  const main = document.querySelector('main');
  // A short page opens its own guide after 1.8 seconds: feature-guide.component.ts.
  const guide = document.querySelector('app-universe-feature-guide');
  if (guide?.querySelector('details:not([open])') && guide.previousElementSibling?.getBoundingClientRect().height < 420) return false;
  return Boolean(main?.innerText.trim())
    && !main.querySelector('[aria-busy="true"], .skeleton-loader, .skeleton-row, .spinner-border, .load-status-spinner, .loadingGraphs');
}

export async function waitUntilStill(page, requests, limit = STILL_LIMIT_MS) {
  const deadline = Date.now() + limit;
  let busyAt = Date.now();
  for (let left = limit; left > 0; left = deadline - Date.now()) {
    const asked = Date.now();
    // Timed from out here, because a page that is stuck answers nothing.
    let timer;
    const still = await Promise.race([
      page.evaluate(bodyIsStill, QUIET_MS).catch((error) => {
        // A page that sends the visitor on to another address starts again.
        if (/context was destroyed|because of a navigation/.test(String(error))) return false;
        throw error;
      }),
      new Promise((done) => { timer = setTimeout(done, left, false); }),
    ]).finally(() => clearTimeout(timer));
    const now = Date.now();
    if (now - asked > SLOW_ANSWER_MS) busyAt = now;
    if (still && requests.open.size === 0 && now - Math.max(busyAt, requests.changedAt) >= QUIET_MS) return;
    await new Promise((done) => setTimeout(done, Math.min(LOOK_EVERY_MS, Math.max(0, deadline - now))));
  }
}
