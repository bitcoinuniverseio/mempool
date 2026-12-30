import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { rootedProofReader } from './reconciled-operations.mjs';
import { CURRENT_LIST_PATH, SUCCESSOR_PATH, VERSION_2_LIST_PATH, VERSION_2_PATH, buildSuccessor, validateSuccessor } from './application-source-successor.mjs';
import { COVERAGE_LIST_PATH, RETIREMENT_PATH, ROSTER_LOCK_PATH } from './protocol-retirement.mjs';
import { SUCCESSOR_PREFIX, SUCCESSOR_REVIEW_PATH, currentSnapshotPath, successorReview } from './source-successor.mjs';

const read = rootedProofReader(fileURLToPath(new URL('../..', import.meta.url)));
const json = path => JSON.parse(read(path));
/** The same evidence with one file changed. */
const changed = (target, change) => {
  const document = json(target); const answer = change(document);
  const bytes = Buffer.from(JSON.stringify(answer ?? document));
  return path => (path === target ? bytes : read(path));
};

test('every earlier row is in the list today or retired with a record', () => {
  const stored = json(SUCCESSOR_PATH);
  assert.equal(validateSuccessor(stored, read), true);
  const earlier = JSON.parse(gunzipSync(read(VERSION_2_LIST_PATH))).rows.map(row => row.id);
  const today = new Set(json(CURRENT_LIST_PATH).rows.map(row => row.id));
  assert.equal(earlier.length, 1617);
  assert.deepEqual(stored.retired.map(row => row.id), earlier.filter(id => !today.has(id)).sort());
  assert.deepEqual([...new Set(stored.retired.map(row => row.protocol))].sort(), ['anima', 'patina', 'tandem']);
  assert.equal(stored.retired.length, 11);
  assert(stored.retired.every(row => row.functionalAcceptance === false));
  assert.equal(stored.semanticOperationDenominatorReconciled, false);
});

test('a read of imported Ordex orders is new and untested', () => {
  assert.deepEqual(buildSuccessor(read).added.map(row => [row.id, row.status]), [['PRO-31/objects', 'NOT TESTED']]);
  assert.throws(() => buildSuccessor(changed(CURRENT_LIST_PATH, list => { list.rows.find(row => row.id === 'PRO-31/objects').status = 'PASS LOCAL'; })), /cannot start as passed/);
});

test('a row of a served protocol cannot leave, with or without a record', () => {
  const without = list => { list.rows = list.rows.filter(row => row.id !== 'PRO-01/registry'); };
  assert.throws(() => buildSuccessor(changed(CURRENT_LIST_PATH, without)), /PRO-01\/registry disappeared without a retirement record/);
  assert.throws(() => buildSuccessor(changed(RETIREMENT_PATH, record => { record.protocols[0].protocol = 'runes'; })), /exactly the removed protocols/);
  assert.throws(() => buildSuccessor(changed(RETIREMENT_PATH, record => { record.protocols[0].rows.push({ id: 'PRO-01/registry' }); })), /each of its rows once/);
});

test('a retirement record cannot drop, invent or improve anything', () => {
  for (const [change, message] of [
    [record => { record.protocols.pop(); }, /exactly the removed protocols/],
    [record => { record.protocols[2].rows.pop(); }, /each of its rows once/],
    [record => { record.protocols[0].rows[0].lastStatus = 'PASS'; }, /changed its last status/],
    [record => { record.protocols[0].rows[0].recordSha256 = '0'.repeat(64); }, /no longer matches its history/],
    [record => { record.protocols[0].overlayCommits = []; }, /lacks overlayCommits/],
    [record => { record.functionalAcceptance = true; }, /Expected values/],
    [record => { record.servedReadback.sha256 = '0'.repeat(64); }, /served protocol list changed/],
  ]) assert.throws(() => buildSuccessor(changed(RETIREMENT_PATH, change)), message);
});

test('a protocol that comes back in any of the three lists ends its retirement', () => {
  const lock = path => (path === ROSTER_LOCK_PATH ? Buffer.concat([read(path), Buffer.from('patina\n')]) : read(path));
  assert.throws(() => buildSuccessor(lock), /differs from the pinned one|still in the pinned list/);
  assert.throws(() => buildSuccessor(changed(COVERAGE_LIST_PATH, list => { list.protocols.push({ id: 'tandem' }); })), /coverage protocol list differs/);
  const servedPath = json(RETIREMENT_PATH).servedReadback.path;
  const served = JSON.parse(gunzipSync(read(servedPath))); served.protocols.push({ id: 'anima', readOperationDescriptors: [] });
  assert.throws(() => buildSuccessor(path => (path === servedPath ? gzipSync(JSON.stringify(served)) : read(path))), /served protocol list changed/);
});

test('a new or changed contract needs a reviewed reason', () => {
  assert.throws(() => buildSuccessor(changed(CURRENT_LIST_PATH, list => { list.rows.find(row => row.id === 'PRO-02/registry').route = '/api/other'; })), /PRO-02\/registry is new or changed/);
  assert.throws(() => buildSuccessor(changed(CURRENT_LIST_PATH, list => { list.rows.push({ id: 'PRO-99/new', status: 'NOT TESTED' }); })), /PRO-99\/new is new or changed/);
});

test('the second reconciliation and the list it read stay as they were', () => {
  assert.throws(() => buildSuccessor(changed(VERSION_2_PATH, document => { document.historicalRowCount = 1; })), /second reconciliation changed/);
  assert.throws(() => buildSuccessor(path => (path === VERSION_2_LIST_PATH ? gzipSync('{"rows":[]}') : read(path))), /archived list .* changed/);
});

test('changed source needs a review with an effect and a test that exists', () => {
  const review = successorReview(read);
  assert(review.files.every(file => file.effect && file.tests.length));
  const path = review.files[0].path;
  assert.equal(currentSnapshotPath(path, 'earlier', read), SUCCESSOR_PREFIX + path);
  assert.equal(currentSnapshotPath('frontend/src/app/services/websocket-response-scope.ts', 'earlier', read), 'earlier');
  for (const [change, message] of [
    [document => { document.files[0].effect = 'Fine.'; }, /says too little/],
    [document => { document.files[0].tests = []; }, /names no test/],
    [document => { document.files[0].tests[0].title = 'a test nobody wrote'; }, /Missing test/],
    [document => { document.files[0].sha256 = document.files[0].previousSha256; }, /reviewed snapshot changed/],
    [document => { document.files[0].previousSha256 = '0'.repeat(64); }, /earlier snapshot changed/],
    [document => { document.functionalAcceptance = true; }, /Expected values/],
  ]) assert.throws(() => successorReview(changed(SUCCESSOR_REVIEW_PATH, change)), message);
});
