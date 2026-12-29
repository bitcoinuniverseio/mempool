// A protocol that was removed for good leaves rows behind in the acceptance history.
// This names those rows one by one, keeps what they said, and proves that the
// protocol is gone from the served list, the pinned list and the coverage list.
// A retired row is never accepted and never counted as passed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { REMOVED_PROTOCOL_IDS } from './protocol-contract.mjs';

export const RETIREMENT_PATH = 'docs/acceptance/protocol-retirements-2026-12-27.json';
export const ROSTER_LOCK_PATH = 'docs/protocols/PROTOCOL-ROSTER.lock';
export const COVERAGE_LIST_PATH = 'docs/protocols/PROTOCOL-COVERAGE.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const commit = value => /^[0-9a-f]{40}$/.test(value ?? '');

export function lockedProtocols(bytes) {
  return bytes.toString('utf8').split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
}

/** Gives the retired rows by ID. `priorRows` are the rows of the last list that still held them. */
export function validateRetirements(document, priorRows, currentRows, readProof) {
  assert.equal(document.schemaVersion, 'universe-protocol-retirements-v1');
  assert.equal(document.functionalAcceptance, false);
  const names = document.protocols.map(row => row.protocol);
  assert.deepEqual([...names].sort(), [...REMOVED_PROTOCOL_IDS].sort(), 'Retirements must name exactly the removed protocols');

  // Three independent places have to agree that the protocol is gone.
  const locked = lockedProtocols(readProof(ROSTER_LOCK_PATH));
  const coverage = JSON.parse(readProof(COVERAGE_LIST_PATH)).protocols.map(row => row.id);
  const readback = document.servedReadback;
  const servedBytes = gunzipSync(readProof(readback.path));
  assert.equal(sha256(servedBytes), readback.sha256, 'The served protocol list changed after it was read');
  const served = JSON.parse(servedBytes);
  const servedIds = served.protocols.map(row => row.id);
  assert.equal(served.sourceSha, readback.sourceSha);
  assert.equal(servedIds.length, readback.protocolCount);
  assert.equal(served.protocols.reduce((sum, row) => sum + row.readOperationDescriptors.length, 0), readback.operationCount);
  for (const [name, ids] of [['pinned', locked], ['coverage', coverage], ['served', servedIds]]) {
    assert.deepEqual([...ids].sort(), [...locked].sort(), `The ${name} protocol list differs from the pinned one`);
    for (const id of names) assert(!ids.includes(id), `${id} is retired and still in the ${name} list`);
  }

  const currentById = new Map(currentRows.map(row => [row.id, row]));
  const retired = new Map();
  for (const entry of document.protocols) {
    assert(/^\d{4}-\d\d-\d\d$/.test(entry.removedOn) && entry.reason?.length > 20, `${entry.protocol} lacks a date or a reason`);
    for (const change of ['overlayCommits', 'explorerCommits']) {
      assert(entry[change].length > 0 && entry[change].every(commit), `${entry.protocol} lacks ${change}`);
    }
    const identity = currentById.get(entry.identityRow);
    assert.equal(identity?.entry, entry.protocol, `${entry.protocol} lost its identity row`);
    assert.notEqual(identity.status, 'PASS');
    const rows = priorRows.filter(row => row.kind === 'protocol-operation' && row.protocol === entry.protocol);
    assert.deepEqual(entry.rows.map(row => row.id).sort(), rows.map(row => row.id).sort(), `${entry.protocol} must list each of its rows once`);
    for (const row of rows) {
      const kept = entry.rows.find(candidate => candidate.id === row.id);
      assert(!currentById.has(row.id), `${row.id} is retired and still in the current list`);
      assert.equal(kept.recordSha256, sha256(Buffer.from(JSON.stringify(row))), `${row.id} no longer matches its history`);
      assert.equal(kept.lastStatus, row.status, `${row.id} changed its last status`);
      retired.set(row.id, { id: row.id, protocol: entry.protocol, lastStatus: row.status, recordSha256: kept.recordSha256, functionalAcceptance: false });
    }
  }
  return retired;
}
