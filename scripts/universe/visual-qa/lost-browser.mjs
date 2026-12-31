const LOST = /Target page, context or browser has been closed|Execution context was destroyed/;
/** The tab the last route left behind hangs, or sits between two documents, before this route is asked for. */
const STUCK = /Timeout \d+ms exceeded|Access is denied for this document/;
/** How long to wait before each new browser when even an empty tab would not open. */
const EMPTY_TAB_WAITS = [2_000, 10_000, 30_000];

/**
 * Whether a case whose browser died is measured again, and after how long.
 *
 * A browser lost on an empty tab was never asked for the site, so that says
 * nothing about the page: it gets three new browsers, spaced out so a busy
 * machine can recover. Once the site has been asked for, one loss is forgiven
 * and a second fails the page. A page that reloaded itself is never forgiven.
 * A tab that hangs while it is being emptied is the last route's doing, so the
 * next route gets one new browser for that too.
 *
 * Returns the losses so far and the wait in milliseconds, or null to fail.
 */
export function afterLostBrowser({ phase, reloads, error, losses = { empty: 0, site: 0 } }) {
  if (reloads) return null;
  if (!LOST.test(String(error)) && !(phase === 'session-reset' && STUCK.test(String(error)))) return null;
  if (phase === 'page-creation') {
    const wait = EMPTY_TAB_WAITS[losses.empty];
    return wait === undefined ? null : { wait, losses: { ...losses, empty: losses.empty + 1 } };
  }
  return losses.site ? null : { wait: 0, losses: { ...losses, site: 1 } };
}
