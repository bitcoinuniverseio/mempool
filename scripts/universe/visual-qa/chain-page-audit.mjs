/**
 * What a public chain page has to be true about, given the document behind it.
 *
 * Kept apart from the browser run in `chain-page-smoke.mjs` so it can be
 * tested. A gate that has only ever passed has not shown that it can fail, and
 * every defect this exists for shipped past a suite that was green: the pages
 * were rendered from fixtures, the API was read without a browser, and the
 * origin served an older build than either of them measured.
 *
 * Nothing here hard-codes a tip height, a readiness verdict or a Dogecoin
 * outage. Everything is asserted against the capability document the same run
 * just read, so a chain that truthfully reports it cannot answer passes, and a
 * page that fails to say so does not.
 */

const COMMIT_SHA = /^[0-9a-f]{7,64}$/;

/** The placeholder the overlay published to the public when nothing named it. */
export const PLACEHOLDER_RELEASE = 'development';

/**
 * Phrases the dashboard that shipped used, and this one must not.
 *
 * Each is a specific defect rather than a style preference. "What is happening
 * now" headed a block of static capability metadata describing nothing
 * happening. "Verified summary" and a bare key table were the generic record
 * renderer standing in for a designed page, and a reader cannot tell a page
 * that was designed from one that fell through to a fallback. So the words
 * those fallbacks print are what this looks for.
 */
export const OBSOLETE_DASHBOARD_PHRASES = [
  'What is happening now',
  'Verified summary',
  'Release development',
];

export const CHAIN_NAMES = { dogecoin: 'Dogecoin', zcash: 'Zcash' };

/**
 * The shape of this chain's snapshot identifier, taken from the one the
 * document just reported rather than assumed.
 *
 * Dogecoin's read `dogecoin-mainnet-<32 hex>` and Zcash's `zcash-<40 hex>`, and
 * neither is a contract. Keeping the literal prefix and the length of the
 * hexadecimal run after it survives a change to either, and still tells a whole
 * identifier apart from the shortened form the page shows.
 */
export function snapshotIdentifierShape(snapshotId) {
  const match = String(snapshotId).match(/^(.*?)([0-9a-f]{16,})$/);
  return match ? { prefix: match[1], hexLength: match[2].length } : null;
}

/** Whether any identifier of that shape, whole, appears in this text. */
export function carriesWholeSnapshotIdentifier(text, shape) {
  if (!shape) {
    return false;
  }
  for (let from = 0; ; ) {
    const at = text.indexOf(shape.prefix, from);
    if (at < 0) {
      return false;
    }
    const tail = text.slice(at + shape.prefix.length);
    let run = 0;
    while (run < tail.length && /[0-9a-f]/.test(tail[run])) {
      run += 1;
    }
    if (run >= shape.hexLength) {
      return true;
    }
    from = at + 1;
  }
}

/** A reason code such as `confirmed-history-authority-unavailable`, printed as is. */
export function looksLikeReasonCode(text) {
  return /^[a-z0-9]+(-[a-z0-9]+){2,}$/.test(text.trim());
}

/** What a figure reads when the page has nothing to put there. */
const EMPTY_FIGURE = /^[-\u2013\u2014\s]*$/;

/**
 * The commit the origin serves against the one this run was pointed at.
 *
 * They are compared by prefix in both directions, because the site publishes an
 * abbreviated commit and a release is named by a full one.
 */
export function auditRelease(commit, expected) {
  if (!commit) {
    return { failures: ['release: the origin publishes no frontend commit'], notes: [] };
  }
  if (expected && !expected.startsWith(commit) && !commit.startsWith(expected)) {
    return {
      failures: [`release: the origin serves frontend ${commit}, and this run expected ${expected}`],
      notes: [],
    };
  }
  return { failures: [], notes: [`release: the origin serves frontend ${commit}`] };
}

/**
 * Everything the rendered page has to answer for.
 *
 * `seen` is what the browser observed, in the shape `readPageText` returns, or
 * null when the page carried none of this dashboard's structure at all. That
 * last case is not an error to be thrown: it is the exact state that reached
 * production, an origin serving the dashboard this one replaced, and it has to
 * be reported as the finding it is.
 */
export function auditChainPage({ chain, envelope, seen, observations = {} }) {
  const scope = `page:${chain}`;
  const failures = [];
  const notes = [];
  const fail = (message) => failures.push(`${scope}: ${message}`);
  const pass = (message) => notes.push(`${scope}: ${message}`);
  const name = CHAIN_NAMES[chain] ?? chain;

  if (!envelope) {
    fail('the capability document could not be read, so there is nothing to hold the page to');
    return { failures, notes };
  }
  if (!seen) {
    fail(
      'the page has no live figures, so this origin is not serving the chain dashboard this release ships',
    );
    return { failures, notes };
  }

  // Identity. A page that renders the wrong chain is the failure that put
  // Bitcoin's name on a Dogecoin tab, and it renders perfectly. Compared
  // without case, because the heading is set in capitals by the stylesheet and
  // innerText reports what is rendered.
  const heading = (seen.headings?.[0] ?? '').toLowerCase();
  if (!heading.includes(name.toLowerCase())) {
    fail(
      `the first heading is ${JSON.stringify(seen.headings?.[0] ?? '')}, which does not name ${name}`,
    );
  } else {
    pass(`identifies itself as ${name}`);
  }
  const other = chain === 'dogecoin' ? 'Zcash' : 'Dogecoin';
  if (seen.primary.toLowerCase().includes(other.toLowerCase())) {
    fail(`the ${name} page mentions ${other} in its own content`);
  }

  // The live figures under the title: latest block, typical fee, waiting.
  const figures = seen.figures ?? [];
  if (figures.length < 3) {
    fail(`the page shows ${figures.length} live figure(s), expected three`);
  } else if (figures.some((figure) => !figure.label || !figure.value)) {
    fail('a live figure carries a value with no label, or a label with no value');
  } else {
    pass(`live figures read ${figures.map((figure) => figure.label).join(', ')}`);
  }

  // A figure the chain could not answer shows a dash. A dash where the chain
  // says it is ready is a broken read, and a page with no block at all has to
  // say so in words.
  const latest = figures[0]?.value ?? '';
  const notices = seen.notices ?? [];
  if (EMPTY_FIGURE.test(latest)) {
    if (envelope.ready === true) {
      fail(`${name} reports itself ready and the page shows no latest block`);
    } else if (!notices.length) {
      fail(`${name} has no latest block and the page does not say so`);
    } else {
      pass('no latest block, and the page says so');
    }
  } else {
    pass(`latest block reads ${latest}`);
  }
  for (const notice of notices) {
    if (looksLikeReasonCode(notice)) {
      fail(`the page prints the reason code ${JSON.stringify(notice)} instead of words`);
    }
  }

  // Identifiers belong in the document, not on the page. A new pending
  // snapshot is taken every few seconds, so its shape is checked as well as the
  // value this run read a moment earlier.
  const snapshotId = envelope.mempool?.snapshotId ?? null;
  if (
    snapshotId &&
    (seen.primary.includes(snapshotId) ||
      carriesWholeSnapshotIdentifier(seen.primary, snapshotIdentifierShape(snapshotId)))
  ) {
    fail('a whole snapshot identifier is on the page');
  }

  // Release identity. The document is checked because that is where the value
  // comes from, and the rendered page because that is what a reader saw.
  const releaseSha = envelope.release?.sha;
  if (releaseSha === PLACEHOLDER_RELEASE || !COMMIT_SHA.test(String(releaseSha ?? ''))) {
    fail(
      `the capability document names its release as ${JSON.stringify(releaseSha ?? null)}, which is not a commit`,
    );
  } else if (seen.primary.includes(releaseSha)) {
    fail('a component release identifier is on the page');
  } else {
    pass(`overlay release ${releaseSha}`);
  }

  for (const phrase of OBSOLETE_DASHBOARD_PHRASES) {
    if (seen.primary.includes(phrase)) {
      fail(`the page still says ${JSON.stringify(phrase)}, which belongs to the dashboard this replaced`);
    }
  }

  // Next actions: real destinations, named, and reachable. Reachability is
  // measured by the runner and passed in, because it needs the network.
  const entries = seen.entries ?? [];
  if (!entries.length) {
    fail('the page offers no next action(s)');
  }
  for (const entry of entries) {
    if (!entry.title) {
      fail(`a next action has no visible text: ${JSON.stringify(entry)}`);
      continue;
    }
    if (!entry.href?.startsWith(`/${chain}/`)) {
      fail(
        `the next action ${JSON.stringify(entry.title)} points at ${JSON.stringify(entry.href ?? null)}, which is not a ${name} route`,
      );
      continue;
    }
    const status = observations.entryStatus?.[entry.href];
    if (status === undefined) {
      continue;
    }
    if (status >= 400) {
      fail(`the next action ${entry.href} answered HTTP ${status}`);
    } else {
      pass(`next action ${entry.href} resolves`);
    }
  }

  if (seen.horizontalOverflow > 0) {
    fail(`the page scrolls sideways by ${seen.horizontalOverflow} pixels at 1440`);
  }

  const consoleErrors = observations.consoleErrors ?? [];
  const failedRequests = observations.failedRequests ?? [];
  const foreignRequests = observations.foreignRequests ?? [];
  if (consoleErrors.length) {
    fail(`${consoleErrors.length} console error(s): ${consoleErrors.slice(0, 3).join(' | ')}`);
  }
  if (failedRequests.length) {
    fail(`${failedRequests.length} failed request(s): ${failedRequests.slice(0, 3).join(' | ')}`);
  }
  if (foreignRequests.length) {
    fail(
      `the page requested ${foreignRequests.length} third-party address(es): ${foreignRequests.slice(0, 3).join(' | ')}`,
    );
  }

  return { failures, notes };
}

/**
 * The two sentences the timeline prints when a side is honestly empty.
 *
 * An empty side that says one of these is an early state, not a defect: the
 * block collector has not caught up yet, or the pending set really is clear.
 * An empty side that says nothing is absence dressed as data, and that is the
 * defect these words tell apart.
 */
export const TIMELINE_EMPTY_COPY = {
  confirmed: 'No recent blocks are stored yet',
  future: 'Nothing is waiting right now',
};

/**
 * What the rebuilt dashboard has to be true about, beyond what auditChainPage
 * already holds it to.
 *
 * The state this exists to catch is a chain route that answers 200, renders a
 * page, and the page is the capability report the dashboard replaced: no
 * timeline, no panels, just headings about what the chain can answer. That
 * page passes every network-level check, so the assertions here are
 * structural: a timeline was drawn, its populated cubes name their heights,
 * and an empty side explains itself in the timeline's own words rather than
 * standing there bare.
 */
export function auditDashboardParity(chain, collected) {
  const scope = `dashboard:${chain}`;
  const failures = [];
  const notes = [];
  const fail = (message) => failures.push(`${scope}: ${message}`);
  const pass = (message) => notes.push(`${scope}: ${message}`);

  const headings = collected.headings ?? [];
  const timeline = collected.timeline ?? { present: false };

  if (!timeline.present) {
    // The two absences are told apart because they mean different things: the
    // first is the old build still on the origin, the second is the new build
    // losing its own timeline.
    if (headings.some((heading) => heading.includes('Questions this chain can answer'))) {
      fail(
        'the page leads with the capability report and draws no timeline, so the origin serves the page this dashboard replaced',
      );
    } else {
      fail('the block timeline region is absent, so this is not the rebuilt dashboard');
    }
  } else {
    const future = timeline.futureCubes ?? 0;
    const confirmed = timeline.confirmedCubes ?? 0;
    const emptySides = timeline.emptySides ?? [];
    const explains = (copy) => emptySides.some((text) => text.includes(copy));
    if (future === 0 && confirmed === 0) {
      fail('the timeline has zero cubes on both sides, which is a drawn strip with nothing behind it');
    } else {
      pass(`timeline shows ${future} future slot(s) and ${confirmed} confirmed block(s)`);
      for (const [side, count] of [['future', future], ['confirmed', confirmed]]) {
        if (count > 0) {
          continue;
        }
        if (explains(TIMELINE_EMPTY_COPY[side])) {
          pass(`the ${side} side is empty and says so in its own words, an honest early state`);
        } else {
          fail(`the ${side} side is empty and gives no reason, so absence reads as data`);
        }
      }
      if (timeline.heightsAboveCubes === false) {
        fail('a populated cube carries no height label, so a reader cannot tell which block a cube stands for');
      } else {
        pass('every populated cube carries its height label');
      }
    }
    if (timeline.hasDivider) {
      pass('the timeline carries its divider');
    }
  }

  const panels = collected.panels ?? [];
  if (panels.length) {
    pass(`panels read ${panels.join(', ')}`);
  }

  const consoleErrors = collected.consoleErrors ?? [];
  const failedRequests = collected.failedRequests ?? [];
  if (consoleErrors.length) {
    fail(`${consoleErrors.length} console error(s): ${consoleErrors.slice(0, 3).join(' | ')}`);
  }
  if (failedRequests.length) {
    fail(`${failedRequests.length} failed request(s): ${failedRequests.slice(0, 3).join(' | ')}`);
  }

  return { failures, notes };
}

/** The path segment each section lives under, so a redirect can be told from a render. */
const SECTION_SEGMENTS = { mining: 'mining', graphs: 'graphs', docs: 'docs' };

/**
 * What a section route has to be true about: it stayed where it was sent, it
 * rendered its own content rather than a fallback, and it did so cleanly.
 *
 * The redirect check comes first because it explains the others. A mining
 * route that bounces to the dashboard renders a perfectly healthy page with
 * no mining heading, and without the final path the finding would blame the
 * heading when the route is what moved.
 */
export function auditSectionPage(chain, section, collected) {
  const scope = `${section}:${chain}`;
  const failures = [];
  const notes = [];
  const fail = (message) => failures.push(`${scope}: ${message}`);
  const pass = (message) => notes.push(`${scope}: ${message}`);

  const expected = `/${chain}/${SECTION_SEGMENTS[section] ?? section}`;
  const finalPath = collected.finalPath ?? '';
  if (finalPath !== expected && !finalPath.startsWith(`${expected}/`)) {
    fail(
      `the browser ended at ${JSON.stringify(finalPath || null)} instead of under ${expected}, so the route redirected away`,
    );
  } else {
    pass(`stays at ${finalPath}`);
  }

  const headings = collected.headings ?? [];
  if (section === 'mining') {
    if (headings.some((heading) => heading.toLowerCase().includes('mining'))) {
      pass('renders its own mining heading');
    } else {
      fail('no heading names mining, so the mining page did not render its own content');
    }
  } else if (section === 'graphs') {
    const links = collected.chartNavLinks ?? 0;
    if (links > 0) {
      pass(`the chart shell offers ${links} chart page link(s)`);
    } else {
      fail('the chart shell navigation is absent, so the graphs page did not render');
    }
  } else if (section === 'docs') {
    const sections = collected.docsSections ?? 0;
    const links = collected.docsNavLinks ?? 0;
    if (sections > 0 && links > 0) {
      pass(`the docs render ${sections} section(s) behind a ${links}-entry section list`);
    } else {
      fail(
        `the docs page renders ${sections} section(s) and ${links} section link(s), so the docs did not render`,
      );
    }
  }

  const consoleErrors = collected.consoleErrors ?? [];
  const failedRequests = collected.failedRequests ?? [];
  if (consoleErrors.length) {
    fail(`${consoleErrors.length} console error(s): ${consoleErrors.slice(0, 3).join(' | ')}`);
  }
  if (failedRequests.length) {
    fail(`${failedRequests.length} failed request(s): ${failedRequests.slice(0, 3).join(' | ')}`);
  }

  return { failures, notes };
}
