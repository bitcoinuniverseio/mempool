/**
 * Zoom to the subject of a mostly transparent image.
 *
 * Many inscriptions are trait layers: a small sprite in one corner of an
 * otherwise transparent canvas. Shown as they are, they read as empty
 * squares. This finds the opaque part and redraws it centred, so the tile
 * shows the thing itself.
 */
export type SubjectCrop =
  | { readonly kind: 'empty' }
  | { readonly kind: 'crop'; readonly url: string; readonly light: boolean }
  | { readonly kind: 'keep'; readonly light: boolean };

/** Images larger than this are finished pieces; leave them alone. */
const MAX_SIDE = 512;
/** Crop only when the subject covers less than this share of the canvas. */
const FILL = 0.45;
/** Alpha above this counts as part of the subject. */
const ALPHA = 24;

export function cropToSubject(img: HTMLImageElement | null | undefined): SubjectCrop | null {
  if (!img || typeof document === 'undefined') { return null; }
  if (img.src.startsWith('data:')) { return null; }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h || w > MAX_SIDE || h > MAX_SIDE) { return null; }

  let data: Uint8ClampedArray;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) { return null; }
    ctx.drawImage(img, 0, 0);
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }

  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let luma = 0, opaque = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = row + x * 4;
      if (data[i + 3] > ALPHA) {
        luma += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        opaque++;
        if (x < x0) { x0 = x; }
        if (x > x1) { x1 = x; }
        if (y < y0) { y0 = y; }
        if (y > y1) { y1 = y; }
      }
    }
  }
  if (x1 < 0) { return { kind: 'empty' }; }

  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  if (bw * bh < 4) { return { kind: 'empty' }; }
  // A mostly light subject needs a dark backdrop to be seen, and the reverse.
  const light = luma / opaque > 170;
  if (bw * bh >= w * h * FILL) { return { kind: 'keep', light }; }

  const side = Math.ceil(Math.max(bw, bh) * 1.16);
  try {
    const out = document.createElement('canvas');
    out.width = side;
    out.height = side;
    const ctx = out.getContext('2d');
    if (!ctx) { return null; }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, x0, y0, bw, bh, Math.floor((side - bw) / 2), Math.floor((side - bh) / 2), bw, bh);
    return { kind: 'crop', url: out.toDataURL('image/png'), light };
  } catch {
    return null;
  }
}

/**
 * A coarse fingerprint of a picture. Two copies of one drawing, or two colours
 * of the same trait, land on the same few cells, so a gallery can show one.
 */
export function pictureKey(img: HTMLImageElement | null | undefined): string | null {
  if (!img?.naturalWidth || typeof document === 'undefined') { return null; }
  try {
    const n = 6;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) { return null; }
    ctx.drawImage(img, 0, 0, n, n);
    const d = ctx.getImageData(0, 0, n, n).data;
    let key = '';
    for (let i = 0; i < d.length; i += 4) {
      key += d[i + 3] < 40 ? '.' : (d[i] >> 6).toString(4) + (d[i + 1] >> 6).toString(4) + (d[i + 2] >> 6).toString(4);
    }
    return key;
  } catch {
    return null;
  }
}
