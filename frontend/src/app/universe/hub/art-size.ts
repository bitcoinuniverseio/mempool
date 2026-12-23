export type ArtSize = 'small' | 'medium' | 'large' | 'full';

const WIDTHS: Readonly<Record<ArtSize, number | null>> = { small: 240, medium: 480, large: 960, full: null };

/** Paths whose images this site's own server can cut to size. */
const SIZED = /^\/(?:hub|hub-ext|hub-site|api\/v1\/art\/(?:content|etching)|api\/v1\/showcase\/media)\//;

/** The same artwork at the size it is drawn. Anything else is returned as given. */
export function sizedArt(src: string | null, size: ArtSize): string | null {
  const width = WIDTHS[size];
  if (!src || !width || !SIZED.test(src) || /[?&]w=/.test(src)) { return src; }
  return src + (src.includes('?') ? '&' : '?') + 'w=' + width;
}
