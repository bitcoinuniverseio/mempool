import { inscriptionIdFromField } from '@app/shared/ord/inscription.utils';
import { artworkParts, partsOfCode } from './artwork-parts';

const hex = (s: string): string => Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, '0')).join('');
const push = (h: string): string => (h.length / 2).toString(16).padStart(2, '0') + h;
const data = (h: string): string => '4d' + [(h.length / 2) & 255, (h.length / 2) >> 8].map((b) => b.toString(16).padStart(2, '0')).join('') + h;
const envelope = (contentType: string, body: string, fields = ''): string =>
  '20' + 'ab'.repeat(32) + 'ac' + '0063' + push(hex('ord')) + '0101' + push(hex(contentType)) + fields
  + '00' + (body.match(/.{1,520}/gs) || []).map((part) => data(hex(part))).join('') + '68';
const tx = (script: string) => [{ witness: ['aa'.repeat(64), script, 'c0' + '11'.repeat(32)] }];

const A = 'a1'.repeat(32) + 'i0';
const B = 'b2'.repeat(32) + 'i12';
const SELF = 'cc'.repeat(32) + 'i0';

describe('what an artwork is made of', () => {
  it('lists the inscriptions its code loads, once and in order, without itself', () => {
    const parts = partsOfCode(`<html><script src="/content/${A}"></script>
      <script>const layers=['${B}','${A}','${SELF}'];layers.map(i=>'/content/'+i)</script></html>`, SELF);
    expect(parts).toEqual({ delegate: null, uses: [A, B], outside: [], noOutside: true, changes: false });
  });

  it('names the websites it asks for files', () => {
    const parts = partsOfCode(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"><img src='//cdn.example.org/a.png'>
      <style>body{background:url(https://img.example.com/x.png)}</style>
      <script type="module">import * as T from "https://unpkg.com/three"; fetch('https://api.example.net/v1')</script>`, SELF);
    expect(parts.outside).toEqual(['cdn.example.org', 'fonts.googleapis.com', 'img.example.com', 'unpkg.com', 'api.example.net']);
    expect(parts.noOutside).toBe(false);
  });

  it('does not count links, notes and format names as files it asks for', () => {
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image href="/content/${A}"/></svg>`;
    expect(partsOfCode(drawing, SELF)).toMatchObject({ uses: [A], outside: [], noOutside: true });
    // A website is named, but nothing is loaded from it: neither claim is made.
    for (const code of ['<a href="https://example.com">site</a>', '<!-- <img src="https://example.com/a.png"> -->', '// see https://example.com/licence']) {
      expect(partsOfCode(code, SELF)).toMatchObject({ outside: [], noOutside: false });
    }
  });

  it('says when the picture can change', () => {
    expect(partsOfCode(`fetch('/r/blockheight')`, SELF).changes).toBe(true);
    expect(partsOfCode(`fetch('/r/children/' + id)`, SELF).changes).toBe(true);
    expect(partsOfCode(`fetch('/r/blockhash/840000')`, SELF).changes).toBe(false);
  });

  it('reads the whole code from the reveal transaction', async () => {
    const page = `<script>${'x'.repeat(120_000)}</script><img src="/content/${A}">`;
    expect((await artworkParts(tx(envelope('text/html;charset=utf-8', page)), 0, SELF))?.uses).toEqual([A]);
  });

  it('says nothing about plain pictures, text and files it cannot unpack', async () => {
    expect(await artworkParts(tx(envelope('image/png', 'x')), 0, SELF)).toBeNull();
    expect(await artworkParts(tx(envelope('text/plain', `see ${A}`)), 0, SELF)).toBeNull();
    expect(await artworkParts(tx(envelope('text/html', 'xx', '0109' + push(hex('br')))), 0, SELF)).toBeNull();
    expect(await artworkParts(tx(envelope('text/html', '<b>x</b>')), 1, SELF)).toBeNull();
  });

  it('names the inscription shown in place of a file', async () => {
    const field = '010b' + push('00'.repeat(31) + 'ff' + '0201');
    expect((await artworkParts(tx(envelope('image/png', '', field)), 0, SELF))?.delegate).toBe('ff' + '00'.repeat(31) + 'i258');
    expect(inscriptionIdFromField(new Uint8Array(32))).toBe('00'.repeat(32) + 'i0');
    expect(inscriptionIdFromField(new Uint8Array(31))).toBeNull();
  });
});
