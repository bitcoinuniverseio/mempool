import { describe, expect, it } from 'vitest';
import { SAMPLE_ADDRESS, trackChainFor } from './track-address';

describe('trackChainFor', () => {
  it('recognises each supported chain', () => {
    expect(trackChainFor(SAMPLE_ADDRESS)).toBe('bitcoin');
    expect(trackChainFor('  bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq ')).toBe('bitcoin');
    expect(trackChainFor('bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297')).toBe('bitcoin');
    expect(trackChainFor('DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L')).toBe('dogecoin');
    expect(trackChainFor('t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs')).toBe('zcash');
  });

  it('rejects text that is not an address', () => {
    expect(trackChainFor('')).toBeNull();
    expect(trackChainFor('hello world')).toBeNull();
    expect(trackChainFor('1notanaddressatall')).toBeNull();
    expect(trackChainFor('0x52908400098527886E0F7030069857D2E4169EE7')).toBeNull();
  });
});
