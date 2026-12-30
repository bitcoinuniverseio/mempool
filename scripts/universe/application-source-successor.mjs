// The third reconciliation of the coverage list with its history.
// Version 2 stays as it was written, bound to an archive of the list it read.
// This one starts there: every row of that list is in today's list or retired
// with a record, and every new or changed contract names its reason below.
//   node scripts/universe/application-source-successor.mjs [--check]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { contract, validateReconciliation } from './application-source-reconciliation.mjs';
import { RETIREMENT_PATH, validateRetirements } from './protocol-retirement.mjs';
import { rootedProofReader } from './reconciled-operations.mjs';

export const CURRENT_LIST_PATH = 'docs/acceptance/operation-matrix-source-successor-2026-10-09.json';
export const VERSION_2_PATH = 'docs/acceptance/application-source-reconciliation-2026-10-09.json';
export const VERSION_2_LIST_PATH = 'docs/acceptance/source-proof/source-ledger-v2-bound-0705.json.gz';
export const SUCCESSOR_PATH = 'docs/acceptance/application-source-reconciliation-2026-12-27.json';
const VERSION_2_SHA256 = '3e590355d3df24553939292f2993ca49950f14270f890e36e1b209b6ff94e86c';
const VERSION_2_LIST_SHA256 = '7fa722a5873cf8f73ac4a5f3ab819c50ae2702d1e5d30bce2f817586fc982912';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const lf = bytes => Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));

/** A difference without an entry here stops the check until somebody has looked at it. */
const REVIEWED = new Map([
  ['PRO-31/registry', 'Ordex objects are read from the journal of imported orders. Listings of inscriptions were never proof of an Ordex order.'],
  ['PRO-31/objects', 'The served list declares a read of imported Ordex orders. It has not been exercised here, so it counts as untested.'],
]);

export function buildSuccessor(readProof) {
  const version2Bytes = lf(readProof(VERSION_2_PATH));
  assert.equal(sha256(version2Bytes), VERSION_2_SHA256, 'The second reconciliation changed');
  const listBytes = gunzipSync(readProof(VERSION_2_LIST_PATH));
  assert.equal(sha256(listBytes), VERSION_2_LIST_SHA256, 'The archived list of the second reconciliation changed');
  validateReconciliation(JSON.parse(version2Bytes), listBytes);
  const prior = JSON.parse(listBytes).rows;
  const current = JSON.parse(readProof(CURRENT_LIST_PATH)).rows;
  const priorById = new Map(prior.map(row => [row.id, row]));
  const currentById = new Map(current.map(row => [row.id, row]));
  assert.equal(priorById.size, prior.length, 'Earlier IDs repeat');
  assert.equal(currentById.size, current.length, 'Current IDs repeat');
  const retired = validateRetirements(JSON.parse(readProof(RETIREMENT_PATH)), prior, current, readProof);
  for (const row of prior) {
    assert(currentById.has(row.id) || retired.has(row.id), `${row.id} disappeared without a retirement record`);
  }
  const review = id => {
    const reason = REVIEWED.get(id);
    assert(reason, `${id} is new or changed and nobody has reviewed it`);
    return reason;
  };
  const added = current.filter(row => !priorById.has(row.id)).map(row => {
    assert(!/^PASS/.test(row.status), `${row.id} is new and cannot start as passed`);
    return { id: row.id, status: row.status, contract: contract(row), review: review(row.id) };
  });
  const changed = prior.filter(row => currentById.has(row.id)).flatMap(row => {
    const before = contract(row), after = contract(currentById.get(row.id));
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ id: row.id, before, after, review: review(row.id) }];
  });
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  return {
    schemaVersion: 'universe-application-source-reconciliation-v3',
    status: 'SOURCE-PRESERVED / SEMANTIC-DENOMINATOR-UNRESOLVED',
    previous: { path: VERSION_2_PATH, sha256: VERSION_2_SHA256, list: VERSION_2_LIST_PATH, listSha256: VERSION_2_LIST_SHA256, rowCount: prior.length },
    retirements: { path: RETIREMENT_PATH, sha256: sha256(lf(readProof(RETIREMENT_PATH))) },
    current: {
      path: CURRENT_LIST_PATH,
      rowCount: current.length,
      contractsSha256: sha256(Buffer.from(JSON.stringify(current.map(row => ({ id: row.id, status: row.status, contract: contract(row) })).sort(byId)))),
      encoding: 'UTF-8 JSON of id, status and contract of each row, sorted by id. The list itself is checked against the source by acceptance-matrix.mjs.',
    },
    retired: [...retired.values()].sort(byId),
    added: added.sort(byId),
    changed: changed.sort(byId),
    removedWithoutRecord: [],
    semanticOperationDenominatorReconciled: false,
    functionalAcceptance: false,
  };
}

export function validateSuccessor(document, readProof) {
  assert.deepEqual(document, buildSuccessor(readProof), 'The reconciliation is out of date: read the difference, then write it again');
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const read = rootedProofReader(root);
  const document = buildSuccessor(read);
  if (process.argv.includes('--check')) validateSuccessor(JSON.parse(read(SUCCESSOR_PATH)), read);
  else writeFileSync(resolve(root, SUCCESSOR_PATH), JSON.stringify(document, null, 2) + '\n');
  console.log(`${document.previous.rowCount} earlier rows: ${document.retired.length} retired, ${document.changed.length} changed; ${document.added.length} new; ${document.current.rowCount} today`);
}
