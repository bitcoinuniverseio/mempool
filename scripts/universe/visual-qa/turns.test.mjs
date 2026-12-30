import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUTES } from './capture.mjs';
import { VIEWPORTS, isMeasured, isTurned, missingTurns } from './mobile-check.mjs';

const TURNED = ['tx', 'address', 'dogecoin-tx', 'dogecoin-address', 'zcash-tx', 'zcash-address',
  'intelligence-mining-templates', 'blockspace-overview'];
const COMPACT = ['phone-320', 'phone-360', 'phone-390', 'phone-430', 'phone-landscape', 'tablet-768'];

test('a full run turns eight routes at all six compact windows', () => {
  const due = VIEWPORTS.flatMap((viewport) => ROUTES
    .filter((route) => isMeasured(route, viewport, false) && isTurned(route, viewport))
    .map((route) => `${route.id}@${viewport.id}`));
  assert.deepEqual(due.sort(), TURNED.flatMap((route) => COMPACT.map((viewport) => `${route}@${viewport}`)).sort());
});

test('a page that was drawn and never turned is missing', () => {
  const turns = [{ route: 'tx', viewport: 'phone-320', position: 'judged' }];
  assert.deepEqual(missingTurns(['tx@phone-320', 'zcash-tx@phone-360'], turns), ['zcash-tx@phone-360']);
  assert.deepEqual(missingTurns(['tx@phone-320'], turns), []);
});

test('every other route keeps its windows', () => {
  const at = (id) => VIEWPORTS.filter((viewport) => isMeasured({ id }, viewport, false)).map((viewport) => viewport.id);
  assert.deepEqual(at('vaults-simulate'), ['phone-320', 'phone-390', 'phone-landscape']);
  assert.equal(at('home').length, VIEWPORTS.length);
});
