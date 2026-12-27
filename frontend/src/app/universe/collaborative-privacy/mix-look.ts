/** Shared by the pages about mixing. */
export const MIX_STYLES = `
  .mix { max-width: clamp(720px, 63.0857vw, 972px); padding-bottom: 4rem; padding-top: 2rem; text-align: center; }
  h1 { font-weight: 700; margin: 0; }
  h2 { font-size: 1.25rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  .lead-in { font-size: 1.125rem; margin: .5rem 0 1.5rem; }
  figure { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); margin: 0 0 1rem; padding: 1rem; }
  figure svg { display: block; margin: 0 auto; max-width: clamp(480px, 45.7143vw, 672px); width: 100%; }
  figcaption { font-weight: 600; margin-top: .75rem; }
  rect { fill: var(--u-surface-inset); stroke: var(--u-text-secondary); stroke-width: 2; }
  .you rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
  .way { fill: none; stroke: var(--u-text-secondary); stroke-width: 2; }
  circle { fill: var(--u-brand); }
  .swap { fill: none; stroke: var(--u-brand-contrast); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; }
  text { fill: var(--u-text-primary); font-size: 16px; font-weight: 700; text-anchor: middle; }
  .know { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-brand); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: grid; gap: 1rem; grid-template-columns: 56px 1fr; margin-bottom: 1.5rem; padding: 1.25rem; text-align: left; }
  .know svg { fill: none; height: 56px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 56px; }
  .know img { border-radius: 12px; }
  .know p { margin: .25rem 0 0; }
  nav { display: grid; gap: .75rem; }
  nav a { align-items: center; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; font-weight: 600; justify-content: center; min-height: 52px; padding: .5rem 1rem; text-decoration: none; }
  nav .main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
  a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  app-joinmarket-warning { display: block; margin-bottom: 1.5rem; text-align: left; }
  .cards { display: grid; gap: 1rem; list-style: none; margin: 0 0 1.5rem; padding: 0; text-align: left; }
  .cards li { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); padding: 1.25rem 1rem; }
  dl { display: grid; gap: .25rem 1rem; grid-template-columns: auto 1fr; margin: .75rem 0 0; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { margin: 0; overflow-wrap: anywhere; text-align: right; }
  @media (min-width: 576px) { nav { grid-template-columns: 1fr 1fr; } }
`;

const word = (words: Record<string, string>, key: unknown): string => new Map(Object.entries(words)).get(String(key)) ?? $localize`:@@mempool.absp.not-known:Not known`;
export const wayToMix = (protocol: unknown): string => word({ wabisabi: 'WabiSabi', joinmarket: 'JoinMarket', whirlpool_archival: 'Whirlpool' }, protocol);
export const healthOf = (status: unknown): string => word({ online: $localize`:@@mempool.connect.online:Online`, degraded: $localize`:@@mempool.mix-word.slow:Slow`, offline: $localize`:@@mempool.mix-word.offline:Offline` }, status);
/** Only a full proof is called one. Everything else says how little is known. */
export const howSure = (classification: unknown): string => new Map([['protocol_proven', $localize`:@@mempool.mix-word.proven-to-be-a-mix:Proven to be a mix`], ['protocol_claimed', $localize`:@@mempool.mix-word.said-to-be-a-mix:Said to be a mix`], ['shape_consistent', $localize`:@@mempool.mix-word.looks-like-a-mix:Looks like a mix`], ['shape_inconsistent', $localize`:@@mempool.mix-word.does-not-look-like-a-mix:Does not look like a mix`]]).get(String(classification)) ?? $localize`:@@mempool.mix-word.we-can-t-say-if-this-is-a-mix:We can’t say if this is a mix`;
/** An exact amount in BTC without trailing zeros. */
export const btcOf = (sats: unknown): string => typeof sats === 'number' && Number.isSafeInteger(sats) && sats >= 0 ? (sats / 1e8).toFixed(8).replace(/\.?0+$/, '') + ' BTC' : $localize`:@@mempool.absp.not-known:Not known`;
