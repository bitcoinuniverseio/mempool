/**
 * Waits until a page has stopped changing, instead of a fixed time.
 *
 * Settled means, for `quiet` milliseconds without a break: no request under
 * way, no image, font or finite animation still running, and every element in
 * the same place. A page that never gets there is let go after `limit`, which
 * is the fixed wait this replaces, so no page waits longer than it used to.
 */
export const SETTLE = { min: 500, quiet: 500, limit: 2_400, step: 100 };

// These stay open for as long as the page does.
const ENDLESS = new Set(['eventsource', 'websocket']);

/** Counts the requests under way in a page or a context. Attach before navigating. */
export function watchRequests(page) {
  const open = new Set();
  const started = (request) => { if (!ENDLESS.has(request.resourceType())) open.add(request); };
  const ended = (request) => open.delete(request);
  page.on('request', started);
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
  return {
    pending: () => open.size,
    stop: () => {
      page.off('request', started);
      page.off('requestfinished', ended);
      page.off('requestfailed', ended);
    },
  };
}

/** Runs in the page. Returns null while something is still loading or moving. */
export function layoutSignature() {
  if (document.readyState !== 'complete' || document.fonts?.status === 'loading') return null;
  // <main> itself is busy while the code of a route is still on its way.
  if (document.querySelector('main[aria-busy="true"], main [aria-busy="true"]')) return null;
  // A page with little on it opens its "How it works" by itself after 1.8 s
  // (feature-guide.component.ts, below 420 px). Closed there means still to come.
  const guide = document.querySelector('details.fg-wrap:not([open])');
  const shown = guide?.closest('app-universe-feature-guide')?.previousElementSibling;
  if (shown && shown.tagName !== 'ROUTER-OUTLET' && shown.getBoundingClientRect().height < 420) return null;
  for (const img of document.images) if (!img.complete && img.loading !== 'lazy') return null;
  for (const animation of document.getAnimations?.() ?? []) {
    if (animation.playState === 'running' && animation.effect?.getComputedTiming().endTime !== Infinity) return null;
  }
  let hash = 0;
  let count = 0;
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    count++;
    for (const n of [r.left, r.top, r.width, r.height]) hash = (hash * 31 + Math.round(n * 4)) | 0;
  }
  return `${count}:${hash}:${document.documentElement.scrollWidth}:${document.documentElement.scrollHeight}`;
}

/** Resolves with the time waited and whether the page settled. */
export async function waitUntilSettled(page, requests, options = {}) {
  const { min, quiet, limit, step, now } = { ...SETTLE, now: Date.now, ...options };
  const start = now();
  let last = null;
  let since = start;
  for (;;) {
    // Read before the layout, so a request that ends meanwhile counts as open.
    const pending = requests.pending();
    const signature = await page.evaluate(layoutSignature);
    const at = now();
    if (pending > 0 || signature === null || signature !== last) {
      last = pending > 0 ? null : signature;
      since = at;
    }
    const waited = at - start;
    if (last !== null && waited >= min && at - since >= quiet) return { waited, settled: true };
    if (waited >= limit) return { waited, settled: false };
    await page.waitForTimeout(Math.min(step, limit - waited));
  }
}
