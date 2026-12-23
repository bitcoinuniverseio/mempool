import { Route, UrlSegment } from '@angular/router';

/** Matches `<first>/<0x value>`, which no Bitcoin page can answer. */
const evm = (first: string, value: RegExp) => (segments: UrlSegment[]) =>
  segments.length === 2 && segments[0].path === first && value.test(segments[1].path) ? { consumed: segments, posParams: { value: segments[1] } } : null;

/** Addresses people already have for these tokens, or would type. They come before the Bitcoin pages. */
export const ABSP_LINKS: Route[] = [
  { path: 'dbtc', pathMatch: 'full', redirectTo: 'protocols/absp/dbtc' },
  { path: 'absp', pathMatch: 'full', redirectTo: 'protocols/absp' },
  { path: 'absp/tx/:hash', redirectTo: 'protocols/absp/tx/:hash' },
  { path: 'absp/contract/:reference', redirectTo: 'protocols/absp/:reference' },
  { path: 'absp/:reference', redirectTo: 'protocols/absp/:reference' },
  { matcher: evm('tx', /^0x[0-9a-f]{64}$/i), redirectTo: 'protocols/absp/tx/:value' },
];
