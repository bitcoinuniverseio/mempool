import { MAXIMUM_GROUP_LENGTH, MAXIMUM_LABEL_LENGTH, sanitizeLabel } from '@app/universe/portfolio/portfolio-watchlist.service';
import { importJson, splitCsvRows, type ImportEntry } from '../workspace/workspace-import';

export type AddressContext = (address: string) => { readonly chain: string; readonly network: string } | null;

export interface AddressList {
  readonly entries: readonly ImportEntry[];
  /** Lines, counted from 1, that hold no address of a supported chain. */
  readonly wrongLines: readonly number[];
  /** How many times an address was listed again. Each is kept once. */
  readonly repeated: number;
}

const HEADER = 'address';
const CHAINS = new Set(['bitcoin', 'dogecoin', 'zcash']);
/** How many wrong lines are named before the rest is only counted. */
const NAMED_LINES = 5;

interface Row { readonly line: number; readonly address: string; readonly chain: string; readonly network: string; readonly label: string; readonly group: string }

/** One line of a list: `address`, `address, name` or `address, chain, network, name, group`. */
function rowsOfLine(text: string, line: number): Row[] {
  if (!text.includes(',')) {
    const words = text.split(/[\s;]+/).filter(Boolean);
    // Several addresses on one line are all meant. Other words behind an address are its name.
    if (words.length > 1 && words.slice(1).some(word => word.length < 26)) {
      return [{ line, address: words[0], chain: '', network: '', label: words.slice(1).join(' '), group: '' }];
    }
    return words.map(address => ({ line, address, chain: '', network: '', label: '', group: '' }));
  }
  const fields = (splitCsvRows(text)[0] ?? []).map(field => field.trim());
  if (fields.length === 2 && !CHAINS.has(fields[1].toLowerCase())) {
    return [{ line, address: fields[0], chain: '', network: '', label: fields[1], group: '' }];
  }
  return [{ line, address: fields[0] ?? '', chain: (fields[1] ?? '').toLowerCase(), network: (fields[2] ?? '').toLowerCase(), label: fields[3] ?? '', group: fields[4] ?? '' }];
}

/**
 * Reads a pasted list of addresses. The portfolio counts every entry as an
 * account, so an address that was listed twice is kept once, and a line that
 * cannot be read is named instead of only refused.
 */
export function readAddressList(text: string, contextOf: AddressContext): AddressList {
  const value = text.trim();
  const wrongLines: number[] = [];
  let rows: Row[];
  if (/^[[{]/.test(value)) {
    const imported = importJson(value);
    const refused = imported.rejections.filter(rejection => !rejection.duplicate);
    wrongLines.push(...refused.map(rejection => Math.max(1, rejection.row)));
    rows = imported.entries.map((entry, index) => ({ ...entry, line: index + 1 }));
    return keepOnce(rows, wrongLines, imported.rejections.length - refused.length, contextOf);
  }
  rows = value.split(/\r?\n/).flatMap((line, index) => line.trim() ? rowsOfLine(line.trim(), index + 1) : []);
  if (rows.length && rows[0].address.toLowerCase() === HEADER) { rows.shift(); }
  return keepOnce(rows, wrongLines, 0, contextOf);
}

function keepOnce(rows: readonly Row[], wrongLines: number[], repeatedBefore: number, contextOf: AddressContext): AddressList {
  const entries: ImportEntry[] = [];
  const seen = new Set<string>();
  let repeated = repeatedBefore;
  for (const row of rows) {
    const context = contextOf(row.address);
    if (!context || (row.chain && row.chain !== context.chain) || (row.network && row.network !== context.network)) {
      if (!wrongLines.includes(row.line)) { wrongLines.push(row.line); }
      continue;
    }
    // Addresses in this format may be written in capitals, for example in a QR code.
    const address = /^BC1[0-9A-Z]+$/.test(row.address) ? row.address.toLowerCase() : row.address;
    const key = `${context.chain}:${context.network}:${address}`;
    if (seen.has(key)) { repeated += 1; continue; }
    seen.add(key);
    entries.push({
      address,
      chain: context.chain,
      network: context.network,
      label: sanitizeLabel(row.label, MAXIMUM_LABEL_LENGTH),
      group: sanitizeLabel(row.group, MAXIMUM_GROUP_LENGTH),
    });
  }
  return { entries, wrongLines: wrongLines.sort((a, b) => a - b), repeated };
}

/** Names the lines to look at, e.g. "Line 3 holds no Bitcoin, Dogecoin or Zcash address." */
export function wrongLinesCopy(lines: readonly number[]): string {
  if (lines.length === 0) { return 'Paste at least one Bitcoin, Dogecoin or Zcash address.'; }
  if (lines.length === 1) { return `Line ${lines[0]} holds no Bitcoin, Dogecoin or Zcash address.`; }
  const named = lines.slice(0, NAMED_LINES).join(', ');
  const more = lines.length > NAMED_LINES ? ` and ${lines.length - NAMED_LINES} more` : '';
  return `Lines ${named}${more} hold no Bitcoin, Dogecoin or Zcash address.`;
}

/** Added to the confirmation when an address was listed more than once. */
export function repeatedCopy(repeated: number): string {
  if (repeated === 0) { return ''; }
  return repeated === 1 ? '. One was listed twice and counts once' : `. ${repeated} repeats were left out`;
}
