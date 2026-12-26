import { humanizeFieldName } from '@app/universe/field-label';

export interface Fact {
  readonly key: string;
  readonly label: string;
  /** One line of text, or null when the value has its own parts. */
  readonly text: string | null;
  /** Hashes, keys and versions keep the data typeface. */
  readonly code: boolean;
  readonly groups: readonly (readonly Fact[])[];
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;
const WORD = /^[a-z]+([_-][a-z]+)+$/;
const CODE = /^(0x)?[0-9a-f]{16,}$|^[a-z0-9]{26,}$/i;

const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === ''
  || (Array.isArray(v) && v.every(isEmpty))
  || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(isEmpty));

function line(value: string | number | boolean | bigint): string {
  if (typeof value === 'boolean') { return value ? 'Yes' : 'No'; }
  if (typeof value === 'number') { return value.toLocaleString('en-US', { maximumFractionDigits: 8 }); }
  const text = String(value);
  if (ISO.test(text) && !Number.isNaN(Date.parse(text))) {
    return new Date(text).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
  return WORD.test(text) ? humanizeFieldName(text) : text;
}

/** A record as labelled facts in plain words. Fields with nothing in them are left out. */
export function factsOf(record: unknown): Fact[] {
  if (record === null || typeof record !== 'object') { return []; }
  return Object.entries(record as Record<string, unknown>)
    .filter(([, value]) => !isEmpty(value))
    .map(([key, value]) => {
      const list = Array.isArray(value) ? value.filter((v) => !isEmpty(v)) : [value];
      const plain = list.every((v) => typeof v !== 'object');
      return {
        key,
        label: humanizeFieldName(key),
        text: plain ? list.map((v) => line(v as string)).join(', ') : null,
        code: plain && list.some((v) => CODE.test(String(v))),
        groups: plain ? [] : list.map((v) => typeof v === 'object' ? factsOf(v) : [{ key: '', label: '', text: line(v as string), code: false, groups: [] }]),
      };
    });
}
