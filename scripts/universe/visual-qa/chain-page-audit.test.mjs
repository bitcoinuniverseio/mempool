/**
 * Proof that the public chain page gate can fail.
 *
 * Every defect it exists for shipped past a suite that was green, so a gate
 * that has only ever passed proves nothing about the next one. Each case here
 * reconstructs a state that actually reached production, or one a change could
 * plausibly reintroduce, and asserts that this gate names it.
 *
 * The passing case is here for the same reason in reverse: a check that fails
 * on healthy output gets switched off, and the honest degraded state of a chain
 * in an index recovery must go through.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  auditChainPage,
  auditDashboardParity,
  auditRelease,
  auditSectionPage,
} from './chain-page-audit.mjs';

const SNAPSHOT = 'dogecoin-mainnet-9304b4b3a53e788898da63a1b52cd509';

/** Dogecoin as production reported it on 2026-08-29, degraded and truthful. */
function envelope(overrides = {}) {
  return {
    schemaVersion: 'universe-chain-capability-v1',
    chain: 'dogecoin',
    network: 'mainnet',
    ready: false,
    mempool: { supported: true, state: 'ready', completeness: 'complete', snapshotId: SNAPSHOT },
    reads: {
      transaction: true,
      block: true,
      address: true,
      outpoint: true,
      feeEstimates: true,
      projectedBlocks: false,
    },
    coverage: {
      confirmedHistory: 'unavailable',
      addressHistory: 'unavailable',
      protocolHistory: 'unavailable',
    },
    degradedReasons: [
      'base-chain-authority-unavailable',
      'confirmed-history-authority-unavailable',
      'protocol-history-unavailable',
    ],
    release: { sha: 'bea93c1ec' },
    ...overrides,
  };
}

/** The page as this release renders it for that document. */
function seenPage(overrides = {}) {
  return {
    primary: [
      'Everything built on Dogecoin.',
      'LATEST BLOCK 6,352,650 3 seconds ago TYPICAL FEE 0.01 DOGE/kB WAITING 214 payments',
      'Track any Dogecoin wallet.',
    ].join('\n'),
    figures: [
      { label: 'LATEST BLOCK', value: '6,352,650' },
      { label: 'TYPICAL FEE', value: '0.01' },
      { label: 'WAITING', value: '214' },
    ],
    notices: [],
    headings: ['Everything built on Dogecoin.', 'Track any Dogecoin wallet.'],
    entries: [
      { href: '/dogecoin/mining', title: 'Open the mining dashboard' },
      { href: '/dogecoin/mempool', title: 'Open pending transactions' },
      { href: '/dogecoin/protocols', title: 'Open protocols' },
    ],
    horizontalOverflow: 0,
    ...overrides,
  };
}

function audit(envelopeOverrides = {}, seenOverrides = {}, observations = {}) {
  return auditChainPage({
    chain: 'dogecoin',
    envelope: envelope(envelopeOverrides),
    seen: seenOverrides === null ? null : seenPage(seenOverrides),
    observations: {
      entryStatus: { '/dogecoin/mining': 200, '/dogecoin/mempool': 200, '/dogecoin/protocols': 200 },
      ...observations,
    },
  });
}

function saidSomethingAbout(result, needle) {
  return result.failures.some((failure) => failure.includes(needle));
}

test('a truthfully degraded chain passes', () => {
  const result = audit();
  assert.deepEqual(result.failures, []);
  assert.ok(result.notes.length > 5);
});

test('a ready chain passes', () => {
  assert.deepEqual(audit({ ready: true, degradedReasons: [] }).failures, []);
});

test('a chain with no latest block has to say so', () => {
  const figures = seenPage().figures.map((figure) => ({ ...figure, value: '\u2013' }));
  assert.ok(saidSomethingAbout(audit({}, { figures }), 'has no latest block and the page does not say so'));
  assert.deepEqual(audit({}, { figures, notices: ['Blocks unavailable.'] }).failures, []);
});

test('a ready chain that shows no latest block is detected', () => {
  const figures = [{ label: 'LATEST BLOCK', value: '\u2013' }, ...seenPage().figures.slice(1)];
  const result = audit({ ready: true }, { figures, notices: ['Blocks unavailable.'] });
  assert.ok(saidSomethingAbout(result, 'reports itself ready and the page shows no latest block'));
});

test('a raw reason code printed instead of words is detected', () => {
  const result = audit({}, { notices: ['base-chain-authority-unavailable'] });
  assert.ok(saidSomethingAbout(result, 'prints the reason code'));
});

test('a figure that lost its label is detected', () => {
  const figures = seenPage().figures.map((figure) => ({ ...figure, label: '' }));
  assert.ok(saidSomethingAbout(audit({}, { figures }), 'value with no label'));
});

test('an empty scan is a failure rather than a pass', () => {
  // A selector change that matches nothing must not read as a clean page.
  const result = audit({}, { figures: [], entries: [], headings: [] });
  assert.ok(saidSomethingAbout(result, 'shows 0 live figure(s)'));
  assert.ok(saidSomethingAbout(result, 'no next action(s)'));
});

test('the dashboard this one replaced is detected', () => {
  // An origin serving the old build renders a page with none of this
  // structure. It loads, it answers 200, and every other check passes.
  const result = auditChainPage({ chain: 'dogecoin', envelope: envelope(), seen: null });
  assert.ok(saidSomethingAbout(result, 'not serving the chain dashboard this release ships'));
});

test('a raw snapshot identifier restored to the primary interface is detected', () => {
  const result = audit({}, { primary: `${seenPage().primary}\nsnapshot ${SNAPSHOT}` });
  assert.ok(saidSomethingAbout(result, 'whole snapshot identifier is on the page'));
});

test('a release the overlay could not name is detected', () => {
  assert.ok(
    saidSomethingAbout(audit({ release: { sha: 'development' } }), 'which is not a commit'),
  );
});

test('a missing release identifier is detected', () => {
  assert.ok(saidSomethingAbout(audit({ release: {} }), 'which is not a commit'));
  assert.ok(saidSomethingAbout(audit({ release: undefined }), 'which is not a commit'));
});

test('a malformed release identifier is detected', () => {
  assert.ok(saidSomethingAbout(audit({ release: { sha: 'HEAD' } }), 'which is not a commit'));
});

test('the wrong chain rendered under the right route is detected', () => {
  const result = audit(
    {},
    {
      headings: ['Everything built on Zcash.'],
      primary: seenPage().primary.replaceAll('Dogecoin', 'Zcash'),
    },
  );
  assert.ok(saidSomethingAbout(result, 'does not name Dogecoin'));
  assert.ok(saidSomethingAbout(result, 'mentions Zcash in its own content'));
});

test('the phrases of the dashboard this replaced are detected', () => {
  const result = audit({}, { primary: `${seenPage().primary}\nWhat is happening now` });
  assert.ok(saidSomethingAbout(result, 'What is happening now'));
});

test('a next action pointing at another chain is detected', () => {
  const result = audit(
    {},
    {
      entries: [
        { href: '/zcash/mempool', title: 'Open pending transactions' },
        { href: '/dogecoin/protocols', title: 'Open protocols' },
      ],
    },
  );
  assert.ok(saidSomethingAbout(result, 'is not a Dogecoin route'));
});

test('a next action whose destination does not answer is detected', () => {
  const result = audit({}, {}, { entryStatus: { '/dogecoin/mempool': 404, '/dogecoin/protocols': 200 } });
  assert.ok(saidSomethingAbout(result, '/dogecoin/mempool answered HTTP 404'));
});

test('a bare link with no visible text is detected', () => {
  const result = audit(
    {},
    {
      entries: [
        { href: '/dogecoin/mempool', title: '' },
        { href: '/dogecoin/protocols', title: 'Open protocols' },
      ],
    },
  );
  assert.ok(saidSomethingAbout(result, 'no visible text'));
});

test('sideways scroll, console errors and third-party requests are detected', () => {
  const result = audit(
    {},
    { horizontalOverflow: 42 },
    {
      consoleErrors: ['TypeError: undefined'],
      failedRequests: ['/api/v1/dogecoin/status HTTP 502'],
      foreignRequests: ['https://example.invalid/pixel.gif'],
    },
  );
  assert.ok(saidSomethingAbout(result, 'scrolls sideways by 42'));
  assert.ok(saidSomethingAbout(result, 'console error(s)'));
  assert.ok(saidSomethingAbout(result, 'failed request(s)'));
  assert.ok(saidSomethingAbout(result, 'third-party address(es)'));
});

/** The rebuilt dashboard as a healthy browser run collects it. */
function dashboardCollected(overrides = {}) {
  const { timeline, ...rest } = overrides;
  return {
    headings: ['Dogecoin dashboard', 'Block timeline', 'Transaction fees', 'Universe Lens', 'Mining'],
    panels: [
      'Block timeline',
      'Transaction fees',
      'Universe Lens',
      'Mining',
      'Waiting to confirm',
      'Recent blocks',
      'Arriving now',
      'Protocol indexers',
      'Subsystem health',
    ],
    consoleErrors: [],
    failedRequests: [],
    ...rest,
    timeline: {
      present: true,
      futureCubes: 3,
      confirmedCubes: 8,
      heightsAboveCubes: true,
      hasDivider: true,
      emptySides: [],
      ...(timeline ?? {}),
    },
  };
}

/** A section page as a healthy browser run collects it. */
function sectionCollected(section, overrides = {}) {
  const base = {
    mining: { headings: ['Dogecoin mining', 'Network', 'Mining pools'], finalPath: '/dogecoin/mining' },
    graphs: { headings: ['Dogecoin charts'], chartNavLinks: 10, finalPath: '/dogecoin/graphs/mempool' },
    docs: {
      headings: ['Dogecoin explorer docs', 'Overview'],
      docsNavLinks: 12,
      docsSections: 12,
      finalPath: '/dogecoin/docs',
    },
  }[section];
  return { consoleErrors: [], failedRequests: [], ...base, ...overrides };
}

test('a healthy rebuilt dashboard passes', () => {
  const result = auditDashboardParity('dogecoin', dashboardCollected());
  assert.deepEqual(result.failures, []);
  assert.ok(result.notes.length >= 3);
});

test('a dashboard without a timeline is detected', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({ timeline: { present: false, futureCubes: 0, confirmedCubes: 0 } }),
  );
  assert.ok(saidSomethingAbout(result, 'timeline region is absent'));
});

test('the capability report standing in for the dashboard is detected as the old build', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({
      headings: ['Questions this chain can answer', 'How much history is readable now'],
      timeline: { present: false, futureCubes: 0, confirmedCubes: 0 },
    }),
  );
  assert.ok(saidSomethingAbout(result, 'the page this dashboard replaced'));
});

test('a timeline with zero cubes on both sides is detected', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({ timeline: { futureCubes: 0, confirmedCubes: 0 } }),
  );
  assert.ok(saidSomethingAbout(result, 'zero cubes on both sides'));
});

test('a populated cube missing its height label is detected', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({ timeline: { heightsAboveCubes: false } }),
  );
  assert.ok(saidSomethingAbout(result, 'no height label'));
});

test('an empty confirmed side that explains itself passes with a note', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({
      timeline: {
        confirmedCubes: 0,
        emptySides: ['No recent blocks are stored yet. They appear as the collector catches up.'],
      },
    }),
  );
  assert.deepEqual(result.failures, []);
  assert.ok(result.notes.some((note) => note.includes('confirmed side is empty and says so')));
});

test('an empty side that gives no reason is detected', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({ timeline: { confirmedCubes: 0, emptySides: [] } }),
  );
  assert.ok(saidSomethingAbout(result, 'gives no reason'));
});

test('console errors and failed answers on the dashboard are detected', () => {
  const result = auditDashboardParity(
    'dogecoin',
    dashboardCollected({
      consoleErrors: ['TypeError: undefined'],
      failedRequests: ['/api/v1/dogecoin/dashboard HTTP 503'],
    }),
  );
  assert.ok(saidSomethingAbout(result, 'console error(s)'));
  assert.ok(saidSomethingAbout(result, 'failed request(s)'));
});

test('each healthy section page passes', () => {
  for (const section of ['mining', 'graphs', 'docs']) {
    const result = auditSectionPage('dogecoin', section, sectionCollected(section));
    assert.deepEqual(result.failures, [], `${section} should pass clean`);
  }
});

test('a mining page redirected to the dashboard is detected', () => {
  // A route that bounces renders a perfectly healthy dashboard, so both the
  // path and the missing heading have to be named.
  const result = auditSectionPage(
    'dogecoin',
    'mining',
    sectionCollected('mining', {
      finalPath: '/dogecoin',
      headings: ['Dogecoin dashboard', 'Transaction fees'],
    }),
  );
  assert.ok(saidSomethingAbout(result, 'redirected away'));
  assert.ok(saidSomethingAbout(result, 'no heading names mining'));
});

test('a graphs page without its chart shell is detected', () => {
  const result = auditSectionPage('dogecoin', 'graphs', sectionCollected('graphs', { chartNavLinks: 0 }));
  assert.ok(saidSomethingAbout(result, 'chart shell navigation is absent'));
});

test('a docs page without its sections is detected', () => {
  const result = auditSectionPage(
    'dogecoin',
    'docs',
    sectionCollected('docs', { docsSections: 0, docsNavLinks: 0 }),
  );
  assert.ok(saidSomethingAbout(result, 'docs did not render'));
});

test('console errors and failed answers on a section page are detected', () => {
  const result = auditSectionPage(
    'dogecoin',
    'docs',
    sectionCollected('docs', {
      consoleErrors: ['ReferenceError: x is not defined'],
      failedRequests: ['/api/v1/dogecoin/status HTTP 500'],
    }),
  );
  assert.ok(saidSomethingAbout(result, 'console error(s)'));
  assert.ok(saidSomethingAbout(result, 'failed request(s)'));
});

test('an origin serving a different build than the release names is detected', () => {
  assert.deepEqual(auditRelease('bea93c1ec', 'bea93c1ec7f608313').failures, []);
  assert.deepEqual(auditRelease('bea93c1ec', null).failures, []);
  assert.ok(
    auditRelease('521a091', 'bea93c1ec7f608313').failures[0].includes('this run expected'),
  );
  assert.ok(auditRelease(null, null).failures[0].includes('publishes no frontend commit'));
});

test('the smoke navigates on the load event, never on network idle', () => {
  // The app polls and holds a WebSocket for the life of every page. Waiting
  // for idle on a slow origin times the navigation out before a single
  // assertion runs, and the run then reports a rendered page as empty.
  const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'chain-page-smoke.mjs'), 'utf8');
  assert.equal(source.includes("'networkidle'"), false);
  assert.ok(source.includes("waitUntil: 'load'"));
});
