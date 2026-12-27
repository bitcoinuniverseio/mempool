#!/usr/bin/env node
// Measures whether one lookup answers "did this transfer arrive?", against our own node.
//   journeys.mjs run <results.jsonl> <end>  one journey a minute until <end>, an ISO time; one process per file
//   journeys.mjs report <results.jsonl>     counts, unknowns, failures, coverage of the calendar time
// A journey is one request GET /api/tx/<txid>, as the transaction page makes it. The node is asked before it and,
// when the two differ, once more after it: a block may arrive in between. Both must name the transaction asked for.
// While the node's disks are overloaded it is not asked ("paused"); a public failure still counts then.
// Only transaction ids are kept.
// Not measured: the page itself, assets of protocols, addresses.
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes, randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const KINDS = { pending: 40, recent: 35, old: 10, replaced: 5, invented: 10 };
export const TIMEOUT_MS = 15_000;

const ID = /^[0-9a-f]{64}$/;

/** What the node knows about txid, in one shape. state: confirmed | pending | absent; null when it did not say. */
export function truthOf(raw, txid) {
  if (!raw || raw.error || raw.paused || !ID.test(txid ?? '') || raw.txid !== txid) return null;
  if (raw.absent === true) return { state: 'absent' };
  const t = raw.tx;
  if (!t || t.txid !== txid || !Array.isArray(t.vout) || !Array.isArray(t.vin)) return null;
  const sats = (v) => Math.round(Number(v) * 1e8);
  const common = { vin: t.vin.length, vout: t.vout.map((o) => sats(o.value)) };
  if (Number(t.confirmations) > 0 && t.blockhash) {
    const coinbase = Boolean(t.vin[0]?.coinbase);
    return { ...common, state: 'confirmed', block: t.blockhash, fee: coinbase ? 0 : t.fee == null ? null : sats(t.fee) };
  }
  if (raw.entry?.fees?.base != null) return { ...common, state: 'pending', fee: sats(raw.entry.fees.base) };
  return null; // known, but neither in the best chain nor waiting: not judged
}

/** What a visitor is told about txid. unknown: no usable answer. other: an answer about another transaction. */
export function answerOf(status, body, txid) {
  if (status === 404) return { state: 'absent' };
  if (status !== 200 || !body || typeof body !== 'object' || typeof body.status?.confirmed !== 'boolean' || !ID.test(body.txid ?? '')) return { state: 'unknown' };
  if (body.txid !== txid) return { state: 'other', confirmed: body.status.confirmed, named: body.txid };
  return {
    state: body.status.confirmed ? 'confirmed' : 'pending', block: body.status.block_hash ?? null,
    vin: Array.isArray(body.vin) ? body.vin.length : -1, vout: Array.isArray(body.vout) ? body.vout.map((o) => Number(o.value)) : [],
    fee: Number.isFinite(body.fee) ? body.fee : null,
  };
}

/** ok | unknown | false-confirmation | wrong-transaction | wrong-state | wrong-details | not-judged */
export function judge(answer, truths) {
  // These two are failures whatever the node says, also when it says nothing.
  if (answer.state === 'unknown') return 'unknown';
  if (answer.state === 'other') return answer.confirmed ? 'false-confirmation' : 'wrong-transaction';
  const known = truths.filter(Boolean);
  if (!known.length) return 'not-judged';
  const same = known.filter((t) => t.state === answer.state && (t.state !== 'confirmed' || t.block === answer.block));
  if (same.length) {
    const t = same[0];
    if (t.state === 'absent') return 'ok';
    return t.vin === answer.vin && t.vout.length === answer.vout.length && t.vout.every((v, i) => v === answer.vout[i])
      && (t.fee === null || t.fee === answer.fee) ? 'ok' : 'wrong-details';
  }
  // The node was asked once only, or gave no second answer: a change in between is possible.
  if (truths.length < 2 || !truths.at(-1)) return 'not-judged';
  return answer.state === 'confirmed' ? 'false-confirmation' : 'wrong-state';
}

const OPEN = ['not-judged', 'paused'];

/** Real transfers only. An invented id counts for false confirmations, never for the success rate.
 *  planned: the minutes of the period; a minute without a result is missing, never good. */
export function summary(rows, period = {}) {
  const from = Date.parse(period.from ?? rows[0]?.at), to = Date.parse(period.to ?? rows.at(-1)?.at);
  const planned = Number.isFinite(to - from) ? Math.floor((to - from) / 60_000) + 1 : 0;
  const real = rows.filter((r) => r.kind !== 'invented');
  const judged = real.filter((r) => !OPEN.includes(r.result));
  const ok = judged.filter((r) => r.result === 'ok');
  const count = (list, key) => list.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {});
  const ms = judged.filter((r) => Number.isFinite(r.ms)).map((r) => r.ms).sort((a, b) => a - b);
  const minutes = new Set(rows.map((r) => Math.floor((Date.parse(r.at) - from) / 60_000)).filter((m) => m >= 0 && m < planned));
  const judgedMinutes = new Set(rows.filter((r) => !OPEN.includes(r.result)).map((r) => Math.floor((Date.parse(r.at) - from) / 60_000)).filter((m) => m >= 0 && m < planned));
  const share = (a, b) => b ? Number((100 * a / b).toFixed(2)) : null;
  return {
    from: Number.isFinite(from) ? new Date(from).toISOString() : null, to: Number.isFinite(to) ? new Date(to).toISOString() : null, days: Number((planned / 1440).toFixed(2)),
    lookups: rows.length, eligible: judged.length, ok: ok.length, percent: share(ok.length, judged.length),
    falseConfirmations: rows.filter((r) => r.result === 'false-confirmation').length,
    results: count(real, 'result'), invented: count(rows.filter((r) => r.kind === 'invented'), 'result'),
    byKind: Object.fromEntries(Object.keys(KINDS).map((k) => [k, count(rows.filter((r) => r.kind === k), 'result')])),
    selectorFailed: rows.filter((r) => r.selectorFailed).length,
    medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : null, p95Ms: ms.length ? ms[Math.floor(ms.length * 0.95)] : null,
    calendar: { plannedMinutes: planned, withResult: minutes.size, judged: judgedMinutes.size, missing: planned - minutes.size, judgedPercent: share(judgedMinutes.size, planned) },
  };
}

export function pickKind(n = randomInt(100)) {
  for (const [kind, share] of Object.entries(KINDS)) { if (n < share) return kind; n -= share; }
  return 'pending';
}

const BASE = process.env.JOURNEYS_BASE ?? 'https://explorer.bitcoinuniverse.io/api';
const HOST = process.env.JOURNEYS_NODE ?? 'universe-indexers-1';
// Runs on the node's machine, read only: at most one block list and three small questions a journey.
const REMOTE = `import json,subprocess,sys,random
LIMIT=75.0
C=['/opt/universe-runtime/bitcoin-31.0/bitcoin-cli','-conf=/etc/bitcoin/bitcoin.conf','-datadir=/var/lib/bitcoind','-rpcclienttimeout=20']
def ask(*a):
    p=subprocess.run(C+list(a),capture_output=True,text=True,timeout=25)
    return (p.returncode,p.stdout,p.stderr)
kind,txid=sys.argv[1],sys.argv[2]
try:
    full=[l for l in open('/proc/pressure/io') if l.startswith('full')][0]; load=float(full.split('avg60=')[1].split()[0])
    if load>=LIMIT:
        print(json.dumps({'txid':txid,'paused':load})); sys.exit(0)
    if txid=='-':
        tip=int(ask('getblockcount')[1]); h=tip-random.randrange(6) if kind=='recent' else random.randrange(1,tip-100)
        b=ask('getblockhash',str(h))[1].strip(); txid=random.choice(json.loads(ask('getblock',b,'1')[1])['tx'])
    out={'txid':txid}
    code,o,e=ask('getrawtransaction',txid,'2')
    if code==0:
        out['tx']=json.loads(o); t=out['tx']; t.pop('hex',None)
        for i in t['vin']: i.pop('txinwitness',None); i.pop('scriptSig',None); i.pop('prevout',None)
        for i in t['vout']: i.pop('scriptPubKey',None)
        if not t.get('confirmations'):
            c,o,e=ask('getmempoolentry',txid)
            if c==0: out['entry']=json.loads(o)
    elif 'No such mempool or blockchain transaction' in e: out['absent']=True
    else: out['error']=str(code)
    print(json.dumps(out))
except SystemExit: raise
except Exception as x: print(json.dumps({'txid':txid,'error':type(x).__name__}))`;

function node(kind, txid) {
  return new Promise((done) => {
    const child = execFile('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, `sudo -n python3 -I - ${kind} ${txid}`],
      { timeout: 90_000, maxBuffer: 32 * 1024 * 1024 }, (error, out) => { try { done(JSON.parse(out)); } catch { done(null); } });
    child.stdin.on('error', () => {}); child.stdin.end(REMOTE);
  });
}

async function get(path) {
  const start = performance.now();
  try {
    const r = await fetch(BASE + path, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not JSON: no usable answer */ }
    return { status: r.status, body, ms: Math.round(performance.now() - start) };
  } catch { return { status: 0, body: null, ms: Math.round(performance.now() - start) }; }
}

async function choose(kind) {
  if (kind === 'invented') return randomBytes(32).toString('hex');
  if (kind === 'pending') { const l = (await get('/mempool/recent')).body; return Array.isArray(l) && l.length ? l[randomInt(l.length)].txid : null; }
  if (kind === 'replaced') {
    const l = (await get('/v1/replacements')).body; const old = Array.isArray(l) ? l.flatMap((x) => (x.replaces ?? []).map((y) => y.tx?.txid)) : [];
    return old.length ? old[randomInt(old.length)] : null;
  }
  return '-';
}

export async function journey(kind = pickKind(), ask = node, fetchTx = get, pick = choose) {
  const row = { at: new Date().toISOString(), kind };
  let chosen = await pick(kind), from = kind;
  // The Explorer's own list failed or is empty: the node chooses, and the lookup still happens.
  if (chosen !== '-' && !ID.test(chosen ?? '')) { row.selectorFailed = true; chosen = '-'; from = 'recent'; }
  const before = await ask(from, chosen); const txid = chosen === '-' ? before?.txid : chosen;
  if (!ID.test(txid ?? '')) return { ...row, ...(before?.paused ? { result: 'paused', load: before.paused } : { result: 'not-judged', why: 'the node did not answer' }) };
  const { status, body, ms } = await fetchTx('/tx/' + txid);
  const answer = answerOf(status, body, txid); const truths = [truthOf(before, txid)]; let last = before;
  let result = judge(answer, truths);
  if (!before?.paused && ['not-judged', 'wrong-details'].includes(result)) { last = await ask(from, txid); truths.push(truthOf(last, txid)); result = judge(answer, truths); }
  if (result === 'not-judged' && last?.paused) result = 'paused';
  return { ...row, txid, status, ms, said: answer.state, named: answer.state === 'other' ? answer.named : body?.txid ?? null, node: truths.map((t) => t?.state ?? null), result, ...(last?.paused ? { load: last.paused } : {}) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , command, file, end] = process.argv; const until = Date.parse(end ?? '');
  const line = (o) => appendFileSync(file, JSON.stringify(o) + '\n');
  if (command === 'report' && file) {
    const all = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); const period = all.find((r) => r.period)?.period;
    const to = period && new Date(Math.min(Date.now(), Date.parse(period.to))).toISOString();
    console.log(JSON.stringify({ planned: period ?? null, ...summary(all.filter((r) => r.result), period && { from: period.from, to }) }, null, 1));
  } else if (command === 'run' && file && until > Date.now()) {
    // One process per file: the lock names its owner, and a dead owner's lock is taken over.
    const lock = file + '.pid';
    if (existsSync(lock)) { try { process.kill(Number(readFileSync(lock, 'utf8')), 0); console.error('already running'); process.exit(1); } catch (e) { if (e.code !== 'ESRCH') throw e; unlinkSync(lock); } }
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    if (!existsSync(file)) line({ period: { from: new Date().toISOString(), to: new Date(until).toISOString() } });
    while (Date.now() < until) {
      const start = Date.now();
      let row; try { row = await journey(); } catch (e) { row = { at: new Date(start).toISOString(), kind: 'pending', result: 'not-judged', why: e.name }; }
      line(row);
      if (['false-confirmation', 'wrong-transaction'].includes(row.result)) console.log(`${row.at} ${row.result} asked ${row.txid} named ${row.named}`);
      await new Promise((r) => setTimeout(r, Math.min(Math.max(5_000, 60_000 - (Date.now() - start)), Math.max(0, until - Date.now()))));
    }
    unlinkSync(lock); console.log(new Date().toISOString() + ' period over');
  } else { console.error('usage: journeys.mjs run <results.jsonl> <end, ISO time in the future> | report <results.jsonl>'); process.exit(2); }
}
