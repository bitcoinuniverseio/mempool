import { describe, expect, it } from 'vitest';
import {
  ALLOWED_UNIVERSE_ORIGINS,
  UNIVERSE_PRODUCTS,
  UNIVERSE_PRODUCT_REGISTRY_VERSION,
  buildUniverseProductUrl,
} from './universe-products';

describe('Universe product switcher registry & safe contextual links (§14)', () => {
  it('exposes all 7 verified first-party products with unique HTTPS allowlisted origins', () => {
    expect(UNIVERSE_PRODUCT_REGISTRY_VERSION).toBe('universe-product-registry-v1');
    expect(UNIVERSE_PRODUCTS.map((p) => p.id)).toEqual([
      'core',
      'explorer',
      'wallet',
      'inscribe',
      'zordinals',
      'stampdex',
      'bitmapworld',
    ]);
    expect(ALLOWED_UNIVERSE_ORIGINS.size).toBe(7);
    for (const product of UNIVERSE_PRODUCTS) {
      expect(product.productionUrl.startsWith('https://')).toBe(true);
      expect(product.productionUrl).not.toContain('dev.explorer');
      expect(product.purpose.length).toBeGreaterThan(5);
    }
  });

  it('builds safe contextual URLs for public collection/block paths and strips sensitive input', () => {
    const core = UNIVERSE_PRODUCTS.find((p) => p.id === 'core')!;
    const bitmapworld = UNIVERSE_PRODUCTS.find((p) => p.id === 'bitmapworld')!;
    const stampdex = UNIVERSE_PRODUCTS.find((p) => p.id === 'stampdex')!;

    expect(buildUniverseProductUrl(core, { pathname: '/collection/bitcoin-frogs' }))
      .toBe('https://bitcoinuniverse.io/collections/bitcoin-frogs');
    expect(buildUniverseProductUrl(bitmapworld, { pathname: '/block/840000' }))
      .toBe('https://bitmapworld.run/?block=840000');
    expect(buildUniverseProductUrl(stampdex, { pathname: '/tx/abc' }))
      .toBe('https://stampdex.fun');

    // Sensitive query/path payloads NEVER propagate across origins
    expect(buildUniverseProductUrl(core, { pathname: '/collection/bitcoin-frogs?xpub=xpub661MyMwAqRbcF' }))
      .toBe('https://bitcoinuniverse.io');
    expect(buildUniverseProductUrl(bitmapworld, { pathname: '/block/840000?psbt=cHNidP8=' }))
      .toBe('https://bitmapworld.run');
  });
});
