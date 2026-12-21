import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProtocolCrosswalk } from './protocol-crosswalk.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');

test('reconciles all 39 pinned live registry entries into 36 active + 3 retired plus 8 additional surfaces', () => {
  const coverage = JSON.parse(
    readFileSync(resolve(REPO_ROOT, 'docs/protocols/PROTOCOL-COVERAGE.json'), 'utf8'),
  );
  const crosswalk = buildProtocolCrosswalk(coverage);
  assert.equal(crosswalk.summary.pinnedLiveRegistryCount, 39);
  assert.equal(crosswalk.summary.activeTargetRegistryCount, 36);
  assert.equal(crosswalk.summary.retiredGovernanceCount, 3);
  assert.deepEqual(crosswalk.summary.retiredIds, ['anima', 'patina', 'tandem']);
  assert.equal(crosswalk.summary.additionalSurfacesCount, 8);
  assert.equal(crosswalk.summary.totalReconciledSurfaces, 47);

  // Ensure op20, op_return, and op_names are all distinct entries
  const allIds = new Set([
    ...crosswalk.registryEntries.map((e) => e.id),
    ...crosswalk.additionalSurfaces.map((e) => e.id),
  ]);
  assert.ok(allIds.has('op_return'));
  assert.ok(allIds.has('op_names'));
  assert.ok(allIds.has('op20'));
  assert.ok(allIds.has('crc20'));
});

test('committed docs/operations/protocol-crosswalk.json matches generator output', () => {
  const coverage = JSON.parse(
    readFileSync(resolve(REPO_ROOT, 'docs/protocols/PROTOCOL-COVERAGE.json'), 'utf8'),
  );
  const expected = JSON.stringify(buildProtocolCrosswalk(coverage), null, 2) + '\n';
  const actual = readFileSync(resolve(REPO_ROOT, 'docs/operations/protocol-crosswalk.json'), 'utf8');
  assert.equal(actual, expected);
});
