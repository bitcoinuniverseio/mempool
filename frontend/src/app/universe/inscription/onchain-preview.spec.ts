import { onchainPreview, parseInscriptionId, tapscriptOf } from './onchain-preview';

const hex = (s: string): string => Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, '0')).join('');
const push = (h: string): string => (h.length / 2).toString(16).padStart(2, '0') + h;
const envelope = (contentType: string, bodyHex: string): string =>
  '20' + 'ab'.repeat(32) + 'ac' + '0063' + push(hex('ord')) + '0101' + push(hex(contentType)) + '00' + push(bodyHex) + '68';
const tx = (...scripts: string[]) => scripts.map((script) => ({ witness: ['aa'.repeat(64), script, 'c0' + '11'.repeat(32)] }));

describe('onchain inscription preview', () => {
  it('splits an inscription id', () => {
    expect(parseInscriptionId('AB'.repeat(32) + 'i3')).toEqual({ txid: 'ab'.repeat(32), index: 3 });
    expect(parseInscriptionId('nope')).toBeNull();
  });

  it('reads the tapscript and skips an annex', () => {
    expect(tapscriptOf(['sig', 'script', 'ctrl'])).toBe('script');
    expect(tapscriptOf(['sig', 'script', 'ctrl', '50aa'])).toBe('script');
    expect(tapscriptOf(['sig'])).toBeNull();
  });

  it('returns text bodies', () => {
    expect(onchainPreview(tx(envelope('text/plain;charset=utf-8', hex('hello'))), 0)).toEqual({ kind: 'text', text: 'hello' });
  });

  it('returns raster images and picks the indexed envelope', () => {
    const preview = onchainPreview(tx(envelope('text/plain', hex('a')), envelope('image/png', '89504e47')), 1);
    expect(preview?.kind).toBe('image');
    expect(preview && preview.kind === 'image' ? Array.from(preview.bytes) : []).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('never returns svg or html', () => {
    expect(onchainPreview(tx(envelope('image/svg+xml', hex('<svg/>'))), 0)).toBeNull();
    expect(onchainPreview(tx(envelope('text/html', hex('<b>x</b>'))), 0)).toBeNull();
    expect(onchainPreview(tx(), 0)).toBeNull();
  });
});
