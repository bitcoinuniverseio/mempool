import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PeerRingComponent, programs, softwareOf, splitAddress, usualPort } from './global-look';

describe('node pages in plain words', () => {
  it('names the program people know and never dresses up an unknown one', () => {
    expect(['/Satoshi:31.0.0/', '/Satoshi:30.2.1/', '/Satoshi:0.21.0/', '/Satoshi:29.2.0/Knots:20251110/', '/btcwire:0.5.0/btcd:0.24.2/', '', null].map(a => softwareOf(a).name))
      .toEqual(['Bitcoin Core 31.0', 'Bitcoin Core 30.2.1', 'Bitcoin Core 0.21.0', 'Bitcoin Knots 29.2', 'btcwire:0.5.0/btcd:0.24.2', 'Not known', 'Not known']);
    expect(softwareOf('/Satoshi:29.2.0/Knots:20251110/').core).toBe(false);
  });
  it('adds up the same program and puts the most used first', () => {
    expect(programs([{ agent: '/Satoshi:30.2.0/', count: 2 }, { agent: '/Satoshi:31.0.0/', count: 2 }, { agent: '/Satoshi:31.0.0(home)/', count: 3 }]).map(p => [p.name, p.count]))
      .toEqual([['Bitcoin Core 31.0', 5], ['Bitcoin Core 30.2', 2]]);
  });
  it('splits a pasted address but leaves everything else alone', () => {
    expect([splitAddress('1.2.3.4:18333', 8333), splitAddress('[2001:db8::7]:8334', 8333), splitAddress('[2001:db8::7]', 8333), splitAddress('2001:db8::7', 8333), splitAddress(' a.org ', 8333)])
      .toEqual([{ host: '1.2.3.4', port: 18333 }, { host: '2001:db8::7', port: 8334 }, { host: '2001:db8::7', port: 8333 }, { host: '2001:db8::7', port: 8333 }, { host: 'a.org', port: 8333 }]);
    expect(['', 'mainnet', 'testnet4', 'signet'].map(usualPort)).toEqual([8333, 8333, 48333, 38333]);
  });
  it('draws one dot per node, and none it cannot count', () => {
    const ring = new PeerRingComponent(); ring.total = 4; ring.locked = 3;
    expect(ring.dots.map(d => d.locked)).toEqual([true, true, true, false]);
    ring.locked = null; expect(ring.dots.some(d => d.locked)).toBe(false);
    ring.total = 0; expect(ring.dots).toEqual([]); expect(ring.says).toBe('Talking to no one right now');
    ring.total = 1; expect(ring.says).toBe('Talking to 1 other node');
  });
  it('gives the size and colour of the dot to the dot alone, never to the words beside it', () => {
    const source = readFileSync('src/app/universe/global-network/global-look.ts', 'utf8');
    const line = source.match(/<p class="key"[^>]*>(.*?)<\/p>/)?.[1] ?? '';
    const rule = source.match(/^\s*(\.key\b[^{]*span[^{]*)\{[^}]*width: 14px/m)?.[1].trim() ?? '';
    const spans = Array.from(line.matchAll(/<span([^>]*)>([^<]*)<\/span>/g), m => ({ dot: m[1].includes('aria-hidden="true"'), words: m[2].trim() }));
    expect(spans.map(span => span.dot)).toEqual([true, false]);
    expect(spans[0].words).toBe('');
    expect(spans[1].words).toContain('encrypted');
    expect(rule).toBe('.key > span[aria-hidden="true"]');
  });
});
