/**
 * Playwright's own WebKit driver asserts when the engine announces a second
 * replacement page before the first has settled. It throws from a connection
 * callback, where no awaited call can catch it, and that ended the process with
 * most window sizes unmeasured. Only that one assertion counts.
 */
export function isWebKitDriverCrash(error) {
  return error?.message === 'Assertion error' && /\bWKPage\._onTargetCreated\b/.test(error?.stack ?? '');
}

/**
 * Decides about an error that reached nobody.
 *
 * The driver raises its assertion inside a promise, so it arrives as a
 * rejection and not as an exception. Both events therefore share one rule.
 *
 * - A sample answer still on its way when the browser dies has nobody to
 *   receive it. The case being measured fails on the same loss.
 * - The driver's assertion closes the browser. That fails the case being
 *   measured, which gets its one new browser like any other lost one, and a
 *   second loss fails it. With the browser already gone, the waiting case
 *   fails by itself.
 * - Anything else still stops the run.
 */
export function handleStrayErrors({ browser, engine, proc = process }) {
  const decide = (error) => {
    if (isWebKitDriverCrash(error) && browser()) {
      const open = browser().isConnected();
      console.log(`[${engine}] The browser driver crashed; ${open ? 'closing this browser' : 'this browser was already gone'}`);
      if (open) browser().close().catch(() => undefined);
      return;
    }
    console.error(error);
    proc.exit(1);
  };
  proc.on('unhandledRejection', (reason) => {
    if (/Target page, context or browser has been closed/.test(String(reason))) return;
    decide(reason);
  });
  proc.on('uncaughtException', decide);
}
