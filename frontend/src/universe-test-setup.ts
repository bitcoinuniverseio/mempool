/**
 * Test bootstrap for the Universe unit suite.
 *
 * Component code localises its user-facing strings with `$localize`. Outside an
 * Angular build there is no compile-time transform for it, so the runtime
 * implementation is installed here and the source text is what assertions see.
 */
import '@angular/localize/init';

/**
 * Angular ships its packages partially compiled. Outside an Angular build there
 * is no linker step, so the JIT compiler has to be present before any Angular
 * class annotation is evaluated.
 */
import '@angular/compiler';

/**
 * Every browser this site supports has `crypto.subtle`. jsdom brings a crypto
 * object without it, and in a shared test worker that is the one a page sees.
 * Node's own is a real implementation, so digests stay real.
 */
import { webcrypto } from 'node:crypto';
if (globalThis.crypto?.subtle === undefined) {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, writable: true, value: webcrypto });
}
