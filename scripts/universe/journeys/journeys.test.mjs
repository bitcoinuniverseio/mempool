import test from 'node:test';
import assert from 'node:assert/strict';
import { answerOf, journey, judge, pickKind, summary, truthOf } from './journeys.mjs';
const id = 'a'.repeat(64), B = 'b'.repeat(64);
const nodeTx = (extra = {}) => ({ txid: id, tx: { txid: id, vin: [{}], vout: [{ value: 0.1 }, { value: 0.29 }], ...extra } });
const conf = nodeTx({ confirmations: 2, blockhash: B, fee: 0.00000141 });
const pend = { ...nodeTx(), entry: { fees: { base: 0.00000141 } } };
const page = (confirmed, extra = {}) => ({ status: 200, body: { txid: id, vin: [{}], vout: [{ value: 10000000 }, { value: 29000000 }], fee: 141, status: { confirmed, block_hash: confirmed ? B : undefined }, ...extra } });
const run = (truths, answer) => { let n = 0; return journey('pending', async () => truths[Math.min(n++, truths.length - 1)], async () => ({ ms: 5, ...answer }), async () => id); };
test('right answers', async () => {
  assert.equal((await run([conf], page(true))).result, 'ok'); assert.equal((await run([pend], page(false))).result, 'ok');
  assert.equal((await run([{ txid: id, absent: true }], { status: 404 })).result, 'ok');
});
test('a confirmation the node never saw is a false confirmation, also for an absent one or another block', async () => {
  assert.equal((await run([pend, pend], page(true))).result, 'false-confirmation');
  assert.equal((await run([{ txid: id, absent: true }], page(true))).result, 'false-confirmation');
  assert.equal((await run([conf], page(true, { status: { confirmed: true, block_hash: 'c'.repeat(64) } }))).result, 'false-confirmation');
});
test('a block that arrives in between is not a mistake', async () => assert.equal((await run([pend, conf], page(true))).result, 'ok'));
test('told "not found" or "pending" wrongly', async () => {
  assert.equal((await run([pend, pend], { status: 404 })).result, 'wrong-state'); assert.equal((await run([conf, conf], page(false))).result, 'wrong-state');
});
test('amounts, fee and empty lists are compared', async () => {
  assert.equal((await run([conf], page(true, { fee: 142 }))).result, 'wrong-details'); assert.equal((await run([conf], page(true, { vout: [] }))).result, 'wrong-details');
  assert.equal((await run([conf], page(true, { vin: undefined }))).result, 'wrong-details');
});
test('no answer is unknown, a silent node judges nobody', async () => {
  for (const s of [0, 429, 500, 502, 503]) assert.equal((await run([conf], { status: s, body: null })).result, 'unknown');
  assert.equal((await run([conf], { status: 200, body: { message: 'x' } })).result, 'unknown');
  assert.equal((await run([null], page(true))).result, 'not-judged'); assert.equal((await run([pend, null], page(true))).result, 'not-judged');
});
test('a coinbase pays no fee; a known but orphaned one is not judged', () => {
  assert.equal(truthOf(nodeTx({ confirmations: 1, blockhash: B, vin: [{ coinbase: 'x' }] }), id).fee, 0); assert.equal(truthOf(nodeTx({ confirmations: 0, blockhash: B }), id), null);
  assert.equal(judge(answerOf(200, page(true).body, id), [null]), 'not-judged');
});
test('the summary keeps the denominator and the calendar honest', () => {
  const r = (kind, result, m) => ({ at: new Date(m * 60_000).toISOString(), kind, result, ms: 10 });
  const rows = [r('pending', 'ok', 0), r('recent', 'unknown', 1), r('invented', 'ok', 2), r('old', 'not-judged', 3), r('old', 'paused', 4), r('invented', 'false-confirmation', 9)];
  const s = summary(rows, { from: new Date(0).toISOString(), to: new Date(19 * 60_000).toISOString() });
  assert.deepEqual([s.eligible, s.ok, s.percent, s.falseConfirmations], [2, 1, 50, 1]);
  assert.deepEqual(s.calendar, { plannedMinutes: 20, withResult: 6, judged: 4, missing: 14, judgedPercent: 20 });
  assert.equal(summary([]).percent, null);
});
const other = 'b'.repeat(64);
test('an answer about another transaction never passes, not even when the node is silent', async () => {
  for (const truth of [conf, pend, null]) {
    assert.equal((await run([truth], page(true, { txid: other }))).result, 'false-confirmation');
    assert.equal((await run([truth], page(false, { txid: other }))).result, 'wrong-transaction');
  }
  for (const txid of [undefined, null, '', id.toUpperCase(), 7]) assert.equal((await run([conf], page(true, { txid }))).result, 'unknown');
});
test('a node that names another transaction proves nothing', async () => {
  assert.equal((await run([{ ...conf, tx: { ...conf.tx, txid: other } }], page(true))).result, 'not-judged');
  assert.equal((await run([{ txid: other, absent: true }], { status: 404 })).result, 'not-judged');
});
test('a public failure counts while the node is silent or spared', async () => {
  assert.equal((await run([null], { status: 503 })).result, 'unknown'); assert.equal((await run([{ txid: id, paused: 80 }], { status: 0 })).result, 'unknown');
  const r = await run([{ txid: id, paused: 80 }], page(true)); assert.deepEqual([r.result, r.load], ['paused', 80]);
});
test('when the list to choose from fails, the node chooses and the lookup still happens', async () => {
  const asked = []; const r = await journey('pending', async (kind, txid) => { asked.push(kind + ' ' + txid); return conf; }, async () => ({ ms: 5, status: 502, body: null }), async () => null);
  assert.deepEqual([r.result, r.selectorFailed, asked[0]], ['unknown', true, 'recent -']);
});
test('every share is reached', () => assert.deepEqual([pickKind(0), pickKind(39), pickKind(40), pickKind(75), pickKind(85), pickKind(99)], ['pending', 'pending', 'recent', 'old', 'replaced', 'invented']));
