/** What the two coin supply pages share: how they look, and their plain words. */
export const SUPPLY_STYLES = `
    .supply { padding-block: 2rem 4rem; }
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0 0 24px; text-align: center; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0 0 16px; text-align: center; }
    .card-box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: block; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); margin: 0 auto 16px; max-width: clamp(760px, 66.5905vw, 1026px); padding: 24px 16px; }
    ul { list-style: none; margin: 0; padding: 0; }
    .tiles { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); text-align: center; }
    .tiles li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); overflow-wrap: anywhere; padding: 14px 8px; }
    .tiles b { display: block; font-size: 1.15rem; }
    .bars { display: grid; gap: 14px; }
    .bars li { display: grid; gap: 4px 12px; grid-template-columns: 1fr auto; }
    .bars i { background: var(--u-surface-inset); border-radius: 999px; grid-column: 1 / -1; height: 14px; overflow: hidden; }
    .bars em { background: #f7931a; border-radius: 999px; display: block; height: 100%; min-width: 3px; }
    .quiet { color: var(--u-text-secondary); margin: 12px auto 0; max-width: clamp(760px, 66.5905vw, 1026px); text-align: center; }
    .from { margin: 8px 0 0; overflow-wrap: anywhere; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
    /* Phones and tablets only: a desktop browser searches folded text and opens it. */
    @media (max-width: 991.98px) { details:not([open]) > :not(summary) { display: none; } }
    dl { margin: 8px 0 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;

const KINDS = new Map([['p2tr', $localize`:@@mempool.supply-word.taproot-bc1p:Taproot, bc1p…`], ['p2wpkh', $localize`:@@mempool.supply-word.segwit-bc1q:SegWit, bc1q…`], ['p2wsh', $localize`:@@mempool.supply.k-script:SegWit script, bc1q…`], ['p2sh', $localize`:@@mempool.supply.k-sh:Script, 3…`], ['p2pkh', $localize`:@@mempool.supply.k-old:Oldest, 1…`], ['p2pk', $localize`:@@mempool.supply.k-bare:Bare key, no address`], ['other', $localize`:@@mempool.supply.k-other:Other`]]);
/** The kind of address, by how it starts. */
export const kind = (type: unknown): string => KINDS.get(String(type).toLowerCase()) ?? String(type);

/** Youngest first, as the server names them. */
const AGES = new Map([['<1 day', $localize`:@@mempool.supply.a1:Under a day`], ['1-7 days', $localize`:@@mempool.supply.a2:1 to 7 days`], ['7-30 days', $localize`:@@mempool.supply.a3:1 to 4 weeks`], ['30-90 days', $localize`:@@mempool.supply.a4:1 to 3 months`], ['90-180 days', $localize`:@@mempool.supply.a5:3 to 6 months`], ['180-365 days', $localize`:@@mempool.supply.a6:6 to 12 months`], ['1-2 years', $localize`:@@mempool.supply.a7:1 to 2 years`], ['2-5 years', $localize`:@@mempool.supply.a8:2 to 5 years`], ['5-10 years', $localize`:@@mempool.supply.a9:5 to 10 years`], ['>=10 years', $localize`:@@mempool.supply.a10:Over 10 years`]]);
/** Smallest first, as the server names them. */
const SIZES = new Map([['<10k sats', $localize`:@@mempool.supply.s1:Under 0.0001 BTC`], ['10k-100k sats', $localize`:@@mempool.supply.s2:0.0001 to 0.001 BTC`], ['100k-1M sats', $localize`:@@mempool.supply.s3:0.001 to 0.01 BTC`], ['1M-10M sats', $localize`:@@mempool.supply.s4:0.01 to 0.1 BTC`], ['10M-100M sats', $localize`:@@mempool.supply.s5:0.1 to 1 BTC`], ['100M-1B sats', $localize`:@@mempool.supply.s6:1 to 10 BTC`], ['>=1B sats', $localize`:@@mempool.supply.s7:10 BTC and more`]]);

/** A count more than a day of blocks behind says nothing about now. */
export function tooOld(value: any, tip: number): boolean {
  const height = value?.block_height ?? value?.blockHeight ?? value?.checkpoints?.[0]?.blockHeight;
  return tip > 0 && typeof height === 'number' && tip - height > 144;
}

export interface Bar { name: string; percent: number; }
const bars = (rows: unknown, field: string, names: Map<string, string>): Bar[] => {
  const order = [...names.keys()], place = (row: Record<string, unknown>): number => { const at = order.indexOf(String(row[field])); return at < 0 ? order.length : at; };
  return Array.isArray(rows) ? [...rows].sort((a, b) => place(a) - place(b)).map(row => ({ name: names.get(row[field]) ?? String(row[field]), percent: row.percent_of_supply })) : [];
};
/** The server sends groups in the order it met them; a person reads them young to old. */
export const agesOf = (cohorts: any): Bar[] => bars(cohorts?.age_cohorts, 'age_band', AGES);
export const sizesOf = (cohorts: any): Bar[] => bars(cohorts?.value_cohorts, 'value_band', SIZES);
export const kindsOf = (cohorts: any): Bar[] => bars(cohorts?.script_types, 'script_type', KINDS);

export function share(value: unknown): string {
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) && n >= 0 && n <= 100 ? (n > 0 && n < 0.1 ? '< 0.1%' : Math.round(n * 10) / 10 + '%') : $localize`:@@mempool.nodes.unknown:Not known`;
}
export function wide(value: unknown): string { const n = Number(value); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) + '%' : '0%'; }
