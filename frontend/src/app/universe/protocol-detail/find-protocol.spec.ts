import { describe, expect, it } from 'vitest';
import { findProtocol } from './protocol-detail.component';

describe('the protocol in the address', () => {
  const roster = ['ordinals', 'rare_sats', 'atomicals_nft', 'brc20', 'src20', 'tap', 'tap_doge', 'op_names', 'op_drop'].map(id => ({ id, aliases: id === 'ordinals' ? ['inscriptions'] : [] })) as any[];
  const found = (id: string): string | undefined => findProtocol(roster, id)?.id;

  it('is found by id, by alias, and the way people write it', () => {
    expect(found('tap')).toBe('tap');
    expect(found('inscriptions')).toBe('ordinals');
    expect(found('brc-20')).toBe('brc20');
    expect(found('rare-sats')).toBe('rare_sats');
    expect(found('atomicals')).toBe('atomicals_nft');
  });

  it('stays unknown when it could be more than one, or none', () => {
    expect(found('op')).toBeUndefined();
    expect(found('atom')).toBeUndefined();
    expect(found('')).toBeUndefined();
  });
});
