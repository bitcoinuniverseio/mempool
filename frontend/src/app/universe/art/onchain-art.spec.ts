import { describe, expect, it } from 'vitest';
import { artContentUrl, compactCount, mixImages, shortRuneName, uniqueLabels } from './onchain-art.service';

describe('on-chain art helpers', () => {
  it('serves inscription content from our own art route', () => {
    const id = 'ab'.repeat(32) + 'i0';
    expect(artContentUrl(id)).toBe(`/api/v1/art/content/${id}`);
  });

  it('shortens counts without losing their size', () => {
    expect(compactCount(7)).toBe('7');
    expect(compactCount(1200)).toBe('1.2k');
    expect(compactCount(1000)).toBe('1k');
    expect(compactCount(98_803)).toBe('99k');
    expect(compactCount(101_521)).toBe('102k');
    expect(compactCount(2_500_000)).toBe('2.5M');
    expect(compactCount(12_000_000)).toBe('12M');
  });

  it('keeps one batch from filling the wall', () => {
    const img = (id: string, size: number) => ({ id, type: 'image/png', size, height: 1 });
    const mixed = mixImages([
      img('aai0', 900), img('aai1', 800), img('aai2', 700), img('aai3', 600),
      img('bbi0', 100), img('cci0', 50),
    ]).map(i => i.id);
    expect(mixed).toEqual(['aai0', 'aai1', 'bbi0', 'cci0', 'aai2', 'aai3']);
  });

  it('lists a bitmap inscribed twice only once', () => {
    const l = (id: string, label: string) => ({ id, label, protocol: 'bitmap' });
    expect(uniqueLabels([l('a', '1.bitmap'), l('b', '2.bitmap'), l('c', '1.bitmap')]).map(x => x.id)).toEqual(['a', 'b']);
  });
});

describe('shortRuneName', () => {
  it('keeps short names and shortens long ones from the middle', () => {
    expect(shortRuneName('UNCOMMON•GOODS')).toBe('UNCOMMON•GOODS');
    expect(shortRuneName('AAAAAAAAAAAAAAABDVZBWFUCQWK')).toBe('AAA…AABDVZBWFUCQWK');
    expect([...shortRuneName('AAAAAAAAAAAAAAABDVZBWFUCQWK')].length).toBe(18);
  });
});
