import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTS, plan } from './edge/statistics-opt-out-plan.mjs';

const NAMES = ['analog', 'awstats', 'webalizer'];
const site = (domain, enabled = 1) => ({ domain, analyzers: NAMES.map(name => ({ name, enabled, enabled_by_user: 0 })) });
const answer = (sites, locked = 0) => ({ result: { status: 1, data: sites, metadata: { locked, analyzers: NAMES.map(name => ({ name, enabled_by_default: 1, available_for_user: 1 })) } } });
const all = () => [site('inscribe.bitcoinuniverse.io'), ...HOSTS.map(host => site(host))];

test('names only the two Explorer hosts, in both directions', () => {
  const seen = plan(answer(all()), { choiceFileExists: false });
  assert.equal(seen.ready, true); assert.equal(seen.sitesUnchanged, 1);
  for (const [list, enabled] of [[seen.changes, 0], [seen.undo, 1]]) {
    assert.deepEqual(list.map(entry => entry.domain), HOSTS); assert.ok(list.every(entry => entry.analyzers.length === 3 && entry.analyzers.every(program => program.enabled === enabled)));
  }
  assert.deepEqual(seen.after.find(entry => entry.domain.startsWith('inscribe')).programs, { analog: 1, awstats: 1, webalizer: 1 });
});

test('is not ready while the account is locked, a choice exists, or another site would change', () => {
  assert.match(plan(answer(all(), 1), { choiceFileExists: false }).blockers[0], /VALIDUSERS/);
  assert.match(plan(answer(all()), { choiceFileExists: true }).blockers[0], /choice file exists/);
  assert.match(plan(answer([site('other.example', 0), ...all()]), { choiceFileExists: false }).blockers[0], /other\.example/);
});

test('refuses an answer it does not understand', () => {
  for (const wrong of [null, {}, answer([site('a.example')]), answer([...all(), site(HOSTS[0])]), answer([{ domain: 'x', analyzers: [] }, ...all()]), { result: { ...answer(all()).result, status: 0 } }]) {
    assert.throws(() => plan(wrong, { choiceFileExists: false }));
  }
  assert.throws(() => plan(answer(all()), {}));
});
