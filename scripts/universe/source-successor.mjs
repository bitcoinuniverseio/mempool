// Which reviewed source text the coverage list is bound to today. The October
// snapshots stay where they are. A file that changed since then needs an entry
// in the review below: what changed, what it means for the reviewed statement,
// and the named tests that hold it. A new hash without that is refused.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const SUCCESSOR_PREFIX = 'docs/acceptance/source-proof/mempool-reviewed-2026-12-27/';
export const SUCCESSOR_REVIEW_PATH = SUCCESSOR_PREFIX + 'review.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const text = value => typeof value === 'string' && value.trim().length > 20;

export function successorReview(readProof) {
  const review = JSON.parse(readProof(SUCCESSOR_REVIEW_PATH));
  assert.equal(review.schemaVersion, 'universe-source-successor-review-v1');
  assert.equal(review.functionalAcceptance, false);
  assert.equal(new Set(review.files.map(file => file.path)).size, review.files.length, 'A reviewed file repeats');
  for (const file of review.files) {
    const previous = sha256(readProof(file.previousSnapshot));
    assert.equal(previous, file.previousSha256, `The earlier snapshot changed: ${file.previousSnapshot}`);
    assert.equal(sha256(readProof(SUCCESSOR_PREFIX + file.path)), file.sha256, `The reviewed snapshot changed: ${file.path}`);
    assert.notEqual(file.sha256, previous, `Unchanged source needs no successor: ${file.path}`);
    assert(text(file.change) && text(file.effect), `The review of ${file.path} says too little`);
    assert(Array.isArray(file.tests) && file.tests.length > 0, `The review of ${file.path} names no test`);
    for (const test of file.tests) {
      assert(readProof(test.file).toString('utf8').includes(test.title), `Missing test in ${test.file}: ${test.title}`);
    }
  }
  return review;
}

const reviews = new WeakMap(); // one reading of the review for each reader
/** The snapshot a source is bound to: the reviewed successor when there is one. */
export function currentSnapshotPath(path, earlier, readProof) {
  if (!reviews.has(readProof)) reviews.set(readProof, successorReview(readProof));
  return reviews.get(readProof).files.some(file => file.path === path) ? SUCCESSOR_PREFIX + path : earlier;
}
