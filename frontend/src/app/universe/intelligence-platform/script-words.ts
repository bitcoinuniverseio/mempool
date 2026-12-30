/** What a pasted piece of Bitcoin code is, told from its shape alone, on the device. */
export type ScriptTool = 'script' | 'descriptor' | 'psbt' | 'transaction' | 'miniscript' | 'taproot';
export type Pasted = ScriptTool | 'txid' | 'address' | 'secret';

const HEX = /^(?:[0-9a-f]{2})+$/i;
const DESCRIPTOR = /^(?:wpkh|pkh|wsh|sh|addr|raw|combo|multi|sortedmulti)\(/;
const POLICY = /^(?:\d+@)?(?:[a-z]+:)?(?:pkh?|pk_[kh]|and|or|thresh|older|after|sha256|hash256|ripemd160|hash160|multi_a|and_[vbn]|or_[bcdi]|andor)\(/;

/** Private keys in any form these tools could be handed. They are never sent. */
export function holdsSecret(text: string): boolean {
  return /\b[xyzYZtuvUV]prv[1-9A-HJ-NP-Za-km-z]{20,}/.test(text) || /(?:^|[^1-9A-HJ-NP-Za-km-z])(?:[5][1-9A-HJ-NP-Za-km-z]{50}|[KLc][1-9A-HJ-NP-Za-km-z]{51})(?![1-9A-HJ-NP-Za-km-z])/.test(text)
    || /^\s*(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}\s*$/.test(text);
}

export function whatIs(value: string): Pasted | null {
  const text = (value || '').trim();
  if (!text) { return null; }
  if (/^cHNid/.test(text) || /^70736274ff/i.test(text)) { return 'psbt'; }
  if (holdsSecret(text)) { return 'secret'; }
  if (/^tr\(/.test(text)) { return 'taproot'; }
  if (DESCRIPTOR.test(text)) { return 'descriptor'; }
  if (POLICY.test(text)) { return 'miniscript'; }
  if (/^(?:bc1|tb1|bcrt1)[02-9ac-hj-np-z]{20,}$/i.test(text) || /^[13mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(text)) { return 'address'; }
  if (HEX.test(text)) {
    if (text.length === 64) { return 'txid'; }
    return /^0[123]000000/.test(text) && text.length > 120 ? 'transaction' : 'script';
  }
  return null;
}

/** The names people know for the output templates Bitcoin Core reports. */
export function lockName(type: string): string {
  const names: Record<string, string> = {
    pubkey: $localize`:@@mempool.code.one-key:One key`, pubkeyhash: $localize`:@@mempool.code.key-1:One key, first address style (1…)`, scripthash: $localize`:@@mempool.code.script-3:A script, by its hash (3…)`,
    witness_v0_keyhash: $localize`:@@mempool.code.key-segwit:One key, SegWit (bc1q…)`, witness_v0_scripthash: $localize`:@@mempool.code.script-segwit:A script, SegWit (bc1q…)`, witness_v1_taproot: 'Taproot (bc1p…)',
    multisig: $localize`:@@mempool.code.several:Several keys`, nulldata: $localize`:@@mempool.code.data-note:A note, not a payment`, nonstandard: $localize`:@@mempool.code.unusual:An unusual script`,
    p2pkh: $localize`:@@mempool.code.key-1:One key, first address style (1…)`, p2sh: $localize`:@@mempool.code.script-3:A script, by its hash (3…)`, p2wpkh: $localize`:@@mempool.code.key-segwit:One key, SegWit (bc1q…)`, p2wsh: $localize`:@@mempool.code.script-segwit:A script, SegWit (bc1q…)`, p2tr: 'Taproot (bc1p…)',
  };
  return names[type] ?? type;
}

/** One rule of a spending policy: a thing you need, or a group of rules. */
export interface Rule { kind: 'key' | 'wait' | 'date' | 'secret' | 'all' | 'any' | 'some'; text: string; full?: string; of?: Rule[]; }

const DAY = 86400;
const READER = /^(?:es|pt|zh)/.test($localize.locale ?? '') ? $localize.locale : undefined;
const count = (n: number): string => n.toLocaleString(READER ?? 'en-US');
function howLong(seconds: number): string {
  if (seconds >= DAY) {
    const n = Math.round(seconds / DAY);
    return n === 1 ? $localize`:@@mempool.code.day:about ${count(n)}:n: day` : $localize`:@@mempool.code.days:about ${count(n)}:n: days`;
  }
  if (seconds >= 3600) {
    const n = Math.round(seconds / 3600);
    return n === 1 ? $localize`:@@mempool.code.hour:about ${count(n)}:n: hour` : $localize`:@@mempool.code.hours:about ${count(n)}:n: hours`;
  }
  const n = Math.max(1, Math.round(seconds / 60));
  return n === 1 ? $localize`:@@mempool.code.minute:about ${count(n)}:n: minute` : $localize`:@@mempool.code.minutes:about ${count(n)}:n: minutes`;
}

function split(text: string): string[] | null {
  const parts: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if ('({['.includes(text[i])) { depth++; }
    if (')}]'.includes(text[i]) && --depth < 0) { return null; }
    if (text[i] === ',' && depth === 0) { parts.push(text.slice(from, i)); from = i + 1; }
  }
  return depth === 0 ? [...parts, text.slice(from)] : null;
}

/** Reads a policy, miniscript or descriptor as a tree of rules. Null when any part is not understood: no half picture. */
export function rulesOf(value: string): Rule | null {
  const keys: string[] = [];
  const key = (name: string): Rule => {
    if (!/^[0-9A-Za-z[\]/'*<>;_-]+$/.test(name)) { throw new Error('key'); }
    if (!keys.includes(name)) { keys.push(name); }
    return { kind: 'key', text: $localize`:@@mempool.code.key:Key ${String.fromCharCode(65 + keys.indexOf(name) % 26)}:name:`, full: name };
  };
  const number = (text: string): number => { if (!/^\d{1,10}$/.test(text)) { throw new Error('number'); } return Number(text); };
  const group = (kind: 'all' | 'any', of: Rule[]): Rule => {
    const flat = of.flatMap(rule => rule.kind === kind ? rule.of! : [rule]);
    return flat.length === 1 ? flat[0] : { kind, text: kind === 'all' ? $localize`:@@mempool.code.all:All of these` : $localize`:@@mempool.code.any:Any one of these`, of: flat };
  };
  const some = (needed: number, of: Rule[]): Rule => {
    if (needed < 1 || needed > of.length) { throw new Error('count'); }
    return needed === of.length ? group('all', of) : needed === 1 ? group('any', of) : { kind: 'some', text: $localize`:@@mempool.code.some:Any ${needed}:needed: of these ${of.length}:total:`, of };
  };
  const read = (raw: string, depth = 0): Rule => {
    if (depth > 24) { throw new Error('depth'); }
    const text = raw.trim().replace(/^\d+@/, '').replace(/^[a-z]+:/, '');
    if (text.startsWith('{') && text.endsWith('}')) { return group('any', (split(text.slice(1, -1)) ?? ['']).map(part => read(part, depth + 1))); }
    const match = /^([a-z0-9_]+)\((.*)\)$/s.exec(text), args = match && split(match[2]);
    if (!match || !args) { throw new Error('shape'); }
    const all = (list: string[]): Rule[] => list.map(part => read(part, depth + 1));
    switch (match[1]) {
      case 'pk': case 'pkh': case 'pk_k': case 'pk_h': case 'wpkh': return key(args[0].trim());
      case 'wsh': case 'sh': return read(args[0], depth + 1);
      case 'tr': return args.length === 1 ? key(args[0].trim()) : group('any', [key(args[0].trim()), ...all(args.slice(1))]);
      case 'multi': case 'sortedmulti': case 'multi_a': case 'sortedmulti_a': return some(number(args[0]), args.slice(1).map(name => key(name.trim())));
      case 'thresh': return some(number(args[0]), all(args.slice(1)));
      case 'and': case 'and_v': case 'and_b': case 'and_n': return group('all', all(args));
      case 'or': case 'or_b': case 'or_c': case 'or_d': case 'or_i': return group('any', all(args));
      case 'andor': { const [a, b, c] = all(args); if (args.length !== 3) { throw new Error('andor'); } return group('any', [group('all', [a, b]), c]); }
      case 'older': {
        const n = number(args[0]), low = n & 0xffff;
        return { kind: 'wait', text: n & (1 << 22) ? $localize`:@@mempool.code.wait:Wait ${howLong(low * 512)}:time:`
          : low === 1 ? $localize`:@@mempool.code.wait-block:Wait ${count(low)}:n: block, ${howLong(low * 600)}:time:`
            : $localize`:@@mempool.code.wait-blocks:Wait ${count(low)}:n: blocks, ${howLong(low * 600)}:time:` };
      }
      case 'after': {
        const n = number(args[0]);
        return { kind: 'date', text: n < 500000000 ? $localize`:@@mempool.code.from-block:From block ${count(n)}:n:` : $localize`:@@mempool.code.from-date:From ${new Date(n * 1000).toLocaleDateString(READER ?? 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}:date:` };
      }
      case 'sha256': case 'hash256': case 'ripemd160': case 'hash160': return { kind: 'secret', text: $localize`:@@mempool.code.a-secret:A secret`, full: args[0] };
      default: throw new Error('name');
    }
  };
  try { return read((value || '').trim().replace(/#[a-z0-9]{8}$/, '')); } catch { return null; }
}
