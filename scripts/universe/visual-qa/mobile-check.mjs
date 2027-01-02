#!/usr/bin/env node
/**
 * The mobile gate.
 *
 * The visual matrix beside this one takes screenshots and reads contrast, and
 * it is good at what a page looks like. It is close to blind to what a page is
 * like to use with a thumb, because almost nothing it measures changes when a
 * control is 38 pixels tall instead of 44, when a field zooms the whole page in
 * on focus, or when the last row of a page sits underneath a fixed bar. Every
 * one of those shipped.
 *
 * So this gate measures the phone, not the picture. It is deliberately built
 * the other way round from the matrix: few page loads, many assertions on each.
 * A page load costs seconds and an assertion costs a millisecond, and the
 * matrix is already the expensive half of the frontend job, so growing coverage
 * here has to be nearly free or it will not be allowed to grow.
 *
 * What it holds the product to, in the order the checks run:
 *
 *   overflow        no page-level sideways scroll at any tested width, and the
 *                   only regions that scroll sideways are ones that say so
 *   fields          no focusable field computes under 16px, which is the
 *                   threshold at which iOS Safari zooms the page and stays
 *                   zoomed
 *   targets         repeated and primary controls clear the 44px floor
 *   fixed layers    nothing the page ends with is underneath the bottom bar,
 *                   and no focused control lands behind either fixed layer
 *   safe areas      the header and the bottom bar pad for a real cutout rather
 *                   than assuming zero
 *   surfaces        an open menu fits the window it is opened in
 *   continuity      rotating the device keeps the route, the query and the
 *                   scroll position
 *
 * Usage:
 *   node mobile-check.mjs --base=http://127.0.0.1:8080
 *   node mobile-check.mjs --base=... --routes=home,tx --viewports=phone-320
 */
import { chromium, devices, firefox, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

import { CHROMIUM_ARGS } from './chromium-args.mjs';
import { ROUTES, installFixtures } from './capture.mjs';
import { readArgs, selectIds } from './qa-args.mjs';
import { gotoRead } from './open-page.mjs';
import { STILL_LIMIT_SHARED_MS, waitUntilStill, watchNextPage } from './page-still.mjs';
import { afterLostBrowser } from './lost-browser.mjs';
import { allowPlainHttp } from './plain-http.mjs';
import { handleStrayErrors, namedAfterCrash } from './stray-errors.mjs';
import { startBrowser, watchCase } from './stuck-browser.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

const args = readArgs(import.meta.url, ['base', 'browser', 'executable', 'out', 'routes', 'shard', 'viewports']);

const BASE = args.base || 'http://localhost:4200';
const OUT = resolve(args.out || join(HERE, 'artifacts-mobile'));
const ENGINES = { chromium, webkit, firefox };
const ENGINE_NAME = args.browser || 'chromium';
const BROWSER = ENGINES[ENGINE_NAME];
if (!BROWSER) {
  throw new Error(`unknown browser "${ENGINE_NAME}"; expected one of ${Object.keys(ENGINES).join(', ')}`);
}

/**
 * Whether this engine can be asked to pretend it is a phone.
 *
 * Chromium and WebKit both take `isMobile`, and it is what makes them report a
 * coarse pointer, which is the whole reason the flag is set. Firefox rejects
 * the option outright rather than ignoring it.
 *
 * That makes Firefox a narrower run rather than a broken one: the window sizes,
 * the overflow, the fixed layers, the safe areas and the rotation are all still
 * measured, and the pointer-conditional rules are not. Which is the honest
 * shape of a Firefox mobile check from a desktop harness, and it is stated in
 * the run's own header rather than left for a reader to assume.
 */
const CAN_EMULATE_MOBILE = ENGINE_NAME !== 'firefox';
// Reusing the page avoids thrashing browser processes in container environments
// like Linux WebKit and Chromium. Firefox retains fresh-page isolation because
// it can stall while navigating a reused document to about:blank.
const REUSE_PAGE = ENGINE_NAME !== 'firefox';

/** The browser being measured with, so a crash outside any awaited call can end it. */
let liveBrowser;

function mobileBrowserLaunchOptions(browser, engineName = 'chromium', executablePath) {
  if (executablePath !== undefined && (engineName !== 'chromium' || typeof executablePath !== 'string' || !executablePath.trim())) {
    throw new Error('--executable requires a nonempty Chromium executable path and --browser=chromium');
  }
  const windowsChromium = process.platform === 'win32' && engineName === 'chromium';
  return {
    // Explicit bounds keep Windows headless Chromium from creating a window
    // against an empty desktop work area. Page viewports remain set below.
    ...(executablePath ? { executablePath } : windowsChromium ? { executablePath: browser.executablePath() } : {}),
    args: engineName === 'chromium' ? [
      ...(windowsChromium ? ['--window-size=1440,1000', '--window-position=0,0'] : []),
      ...CHROMIUM_ARGS,
    ] : [],
  };
}

/**
 * The window sizes that change the answer, not the phones that are popular.
 *
 * A device name is a poor test variable: two phones with the same CSS viewport
 * render identically, and one phone renders four different sizes depending on
 * its browser chrome, its orientation and whether it is sharing the screen. So
 * these are chosen for the layout decisions they sit either side of.
 *
 *   320   the narrowest width still in use, and the one every reflow rule is
 *         written against
 *   360   the most common Android width
 *   390   the most common iPhone width
 *   430   the widest phone, where a two-column compact layout starts to pay
 *   844   a phone on its side: a compact width with almost no height, which is
 *         the state that breaks a header and a bottom bar at the same time
 *   768   the tablet width where the shell is still in its compact form
 *   1024  the first width above the shell breakpoint, kept as the control: a
 *         mobile fix that regresses the desktop shell fails here
 *
 * `insets` asks the browser to report a display cutout. Chromium has no device
 * to take them from, so they are injected as a style rule that overrides the
 * four safe-area custom properties. That measures the thing that actually
 * matters, which is whether the layout reserves room when the numbers are not
 * zero, rather than whether env() works.
 */
const VIEWPORTS = [
  { id: 'phone-320', width: 320, height: 568, compact: true },
  { id: 'phone-360', width: 360, height: 740, compact: true },
  { id: 'phone-390', width: 390, height: 844, compact: true, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { id: 'phone-430', width: 430, height: 932, compact: true },
  { id: 'phone-landscape', width: 844, height: 390, compact: true, landscape: true, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
  { id: 'tablet-768', width: 768, height: 1024, compact: true },
  { id: 'desktop-1024', width: 1024, height: 900, compact: false },
];

/**
 * The touch-target floor, in CSS pixels.
 *
 * WCAG 2.2 AA asks for 24. Apple asks for 44 points and Android for 48 dp, and
 * those are the numbers written for a thumb rather than for a mouse. 44 is the
 * floor here because it is the smaller of the two platform numbers and this
 * gate should fail on things both platforms would call too small, not on the
 * gap between them.
 */
const TOUCH_FLOOR = 44;

/**
 * The smallest a focusable text field may compute to.
 *
 * Not a preference. Below this, iOS Safari zooms the layout viewport in when
 * the field takes focus, and does not zoom back out when it loses it, so the
 * visitor is left panning a page twice as wide as their screen. 16px is where
 * the engine stops doing it.
 */
const FIELD_FLOOR = 16;

/**
 * Every route, walked with a thumb.
 *
 * This used to be a chosen fifteen, on the argument that a page load costs
 * seconds and the shell checks catch most faults anyway. The argument was
 * wrong, and the way it was wrong is worth writing down: running the same
 * checks over the other twenty-nine routes found thirty-six failures on the
 * first pass. Protocol tabs at 31px on seven routes, a select that zoomed an
 * iPhone in on the saved page, an output page with overlapping targets, a
 * replacement timeline scrolling sideways with nothing to say so. None of them
 * were shell faults, and none of them could have been found by a list that did
 * not include the page they were on.
 *
 * A gate that measures the pages someone thought to list measures the author's
 * expectations. The cost is real, so it is paid where it buys something: see
 * FULL_SWEEP_ROUTE_IDS below.
 */
const MOBILE_ROUTE_IDS = args.routes ? String(args.routes).split(',') : ROUTES.map((r) => r.id);

/**
 * The routes that take every window size rather than the narrow three.
 *
 * Seven windows on forty-four routes is three hundred page loads, which is a
 * gate nobody will wait for. Two tiers instead:
 *
 *  * Every route is measured at 320, at 390 and in landscape. Those are the
 *    three that change the answer: the narrowest phone still in use, an
 *    ordinary modern one with a cutout, and the rotation where the bar and the
 *    header are both fighting for the same 390 pixels of height.
 *
 *  * The routes below add 360, 430, the tablet and the desktop control. They
 *    are one of each thing the product is made of, so a breakpoint that goes
 *    wrong between the phone widths, or a wide layout regressed by a mobile
 *    fix, is still caught by something.
 */
const FULL_SWEEP_ROUTE_IDS = new Set([
  'home', 'tx', 'address', 'blocks', 'block', 'graphs', 'protocols',
  'dogecoin-tx', 'zcash-block', 'docs', 'chain-menu',
  'dogecoin', 'zcash-mining', 'dogecoin-graphs', 'zcash-docs',
]);

/** The three window sizes every route is held to. */
const NARROW_VIEWPORT_IDS = new Set(['phone-320', 'phone-390', 'phone-landscape']);

/** Whether this route is measured at this window. A route that is turned runs wherever it is turned. */
export const isMeasured = (route, viewport, all = Boolean(args.viewports)) => all
  || FULL_SWEEP_ROUTE_IDS.has(route.id) || NARROW_VIEWPORT_IDS.has(viewport.id) || isTurned(route, viewport);

const findings = [];
const passes = [];
/** Every turn that happened, and whether the reading position could be judged. */
const turns = [];
/** Focus landing partly under a fixed layer: the AAA rule, reported not gated. */
const grazes = [];

function fail(scope, message) {
  findings.push(`${scope}: ${message}`);
}

function pass(scope, message) {
  passes.push(`${scope}: ${message}`);
}

/**
 * The routes that are turned on their side and back, at every compact window.
 * WebKit 18.2 crashed on a change of width on each of them: the first six in
 * the release of 27 December 2026, the last two in the build that repaired it.
 */
const ROTATED_ROUTE_IDS = new Set([
  'tx', 'address', 'dogecoin-tx', 'dogecoin-address', 'zcash-tx', 'zcash-address',
  'intelligence-mining-templates', 'blockspace-overview',
]);

/** Whether this route is turned at this window. */
export const isTurned = (route, viewport) => viewport.compact && ROTATED_ROUTE_IDS.has(route.id);

/** The turns that were due and did not happen. A page that was drawn but not turned is one. */
export function missingTurns(due, turns) {
  const done = new Set(turns.map((turn) => `${turn.route}@${turn.viewport}`));
  return due.filter((scope) => !done.has(scope));
}

/**
 * Turns the window on its side and back, and says how far the line being read
 * moved on the screen. The scroll offset alone cannot say that: when something
 * arrives above the reader the browser scrolls to keep their line in place, and
 * when it does not, the line moves while the offset stays the same.
 */
export async function rotateAndBack(page, { width, height }) {
  const look = () => page.evaluate(() => {
    if (!window.__lineBeingRead) {
      const texts = Array.from(document.querySelectorAll('main *'))
        .filter((el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.data.trim()))
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.height > 0 && rect.top >= innerHeight * 0.3 && rect.bottom <= innerHeight * 0.8)
        .filter(({ el, rect }) => el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)));
      window.__lineBeingRead = texts[0]?.el;
    }
    const line = window.__lineBeingRead;
    return {
      url: location.pathname + location.search,
      y: Math.round(window.scrollY),
      line: line?.isConnected ? Math.round(line.getBoundingClientRect().top) : null,
    };
  });
  const before = await look();
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(500);
  // WebKit 18.2 emulating a phone changes its own zoom on the turn, to 1.77 or
  // 0.46. The page is laid out as it should be, but the zoom moves the reader.
  const rescaled = () => page.evaluate(() => Math.abs((window.visualViewport?.scale ?? 1) - 1) > 0.01);
  const zoomedOnce = await rescaled();
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(500);
  const after = await look();
  const zoomed = zoomedOnce || await rescaled();
  // A line that has gone leaves only the offset to go by.
  const known = before.line !== null && after.line !== null;
  const moved = known ? Math.abs(after.line - before.line) : Math.abs(after.y - before.y);
  return { before, after, moved, zoomed };
}

/**
 * Everything measured inside the page, in one pass.
 *
 * One evaluate rather than a dozen: each round trip to the browser costs more
 * than all of the arithmetic in here put together, and a single snapshot also
 * means every number describes the same moment. Two probes taken either side of
 * a live update can contradict each other and send the reader looking for a
 * bug that is really a race in the harness.
 */
async function mobileProbe(floors) {
  const { touchFloor, fieldFloor } = floors;
  const doc = document.documentElement;
  const round = (n) => Math.round(n * 100) / 100;

  // A name a reader can act on.
  //
  // Half of what this gate finds is an element with no id and no class, and
  // "a@228x24" tells nobody which anchor on a page of two hundred. Angular's
  // component tag is the useful part, because it names the file to open, so the
  // nearest one is walked up to and prefixed. The `ng-` bookkeeping classes are
  // dropped for the same reason: they change on every build and identify
  // nothing.
  const describe = (el) => {
    if (!el) return '(none)';
    const id = el.id ? `#${el.id}` : '';
    const classes = typeof el.className === 'string' && el.className
      ? el.className.trim().split(/\s+/).filter((c) => !c.startsWith('ng-')).slice(0, 3)
      : [];
    const cls = classes.length ? `.${classes.join('.')}` : '';
    let host = el.parentElement;
    while (host && !host.tagName.startsWith('APP-')) host = host.parentElement;
    const owner = host ? `${host.tagName.toLowerCase()} ` : '';
    return `${owner}${el.tagName.toLowerCase()}${id}${cls}`;
  };

  // --- Sideways overflow ---------------------------------------------------
  //
  // The page-level number first, then the elements responsible for it. A gate
  // that reports "the page is 40px too wide" and stops has told the reader
  // that there is a problem and nothing about where it is, which on a page of
  // two thousand elements is most of the work left undone.
  const overflowBy = doc.scrollWidth - doc.clientWidth;
  const viewportWidth = doc.clientWidth;
  const culprits = [];
  if (overflowBy > 0) {
    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      // Only the elements that actually reach past the right edge, and only
      // the outermost of them: a wide table makes every cell inside it look
      // guilty, and naming the cells buries the table.
      if (rect.right <= viewportWidth + 1) continue;
      if (el.parentElement && el.parentElement.getBoundingClientRect().right > viewportWidth + 1) continue;
      culprits.push(`${describe(el)} reaches ${round(rect.right)} of ${viewportWidth}`);
      if (culprits.length >= 8) break;
    }
  }

  // Regions that scroll sideways on purpose. A wide table of figures is a
  // legitimate thing to pan, and turning every one of them into a stack of
  // cards would destroy the comparison they exist for. What is not legitimate
  // is an element that scrolls sideways without saying so, because a clipped
  // row with no affordance is content that is present and unreachable.
  const scrollers = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.scrollWidth - el.clientWidth <= 1) continue;
    const style = getComputedStyle(el);
    if (style.overflowX !== 'auto' && style.overflowX !== 'scroll') continue;
    scrollers.push({
      el: describe(el),
      // Declared either by a scrollbar the platform paints, by the product's
      // own affordance class, or by a role that says it is a scrollable
      // region to a screen reader.
      declared: Boolean(
        el.closest('[data-scroll-region]')
        || el.matches('.nav-list')
        || el.getAttribute('tabindex') !== null
        || el.getAttribute('role') === 'region',
      ),
      keyboardReachable: el.getAttribute('tabindex') !== null
        || Boolean(el.querySelector('a, button, input, select, textarea, [tabindex]')),
    });
  }

  // Content cut off sideways with no way to reach it.
  //
  // The sibling check above finds a box that scrolls without saying so. This
  // one finds the worse case: a box that does not scroll at all. `overflow-x:
  // hidden` and `clip` both cut the excess away and leave no scrollbar, no
  // drag, and no keyboard route to it, so the page looks finished and part of
  // it is simply gone.
  //
  // Nothing else in this gate could see it. The page-level overflow check
  // reads the document, and the document does not widen when an ancestor
  // clips: `.page-shell` carries `overflow: clip`, so a table 120px too wide
  // for a phone was silently trimmed and every check here passed. That is how
  // the block page lost its miner, the source page lost 384px of licence
  // text, and the address page lost the right-hand half of every address.
  //
  // Two exclusions, both about telling a fault from a technique:
  //
  //  * A box narrower than 40px is the visually-hidden pattern, which clips a
  //    label on purpose so a screen reader keeps it and the screen does not.
  //  * `text-overflow: ellipsis` is deliberate truncation. It says so on the
  //    screen, with the ellipsis, and the full value is on the page it links
  //    to. Cutting a hash short is not the same as cutting a column off.
  //  * `app-truncate` is the same argument one component along. It shortens an
  //    identifier on purpose, shows the head and the tail of it, links to the
  //    page that carries the whole thing, and keeps a hidden full copy inside
  //    itself so a selection copies the real value. Every part of that reads
  //    as clipping from the outside, on every route that prints an identifier.
  //    So the overflow has to be attributed rather than counted: a box is at
  //    fault only when something outside the deliberate machinery is what
  //    sticks out of it.
  const clippers = [];
  for (const el of document.querySelectorAll('body *')) {
    const hidden = el.scrollWidth - el.clientWidth;
    if (hidden <= 2) continue;
    if (el.clientWidth < 40) continue;
    const style = getComputedStyle(el);
    if (style.overflowX !== 'hidden' && style.overflowX !== 'clip') continue;
    if (style.textOverflow === 'ellipsis') continue;
    if (el.closest('app-truncate, [data-clip-ok]')) continue;
    //
    // A wrapper around a deliberate truncation is deliberate too. The link in
    // a dashboard table cell holds one `app-truncate` and nothing else, so its
    // box is the truncation's box and blaming it says the same thing twice.
    const deliberate = (node) => {
      if (node.closest('app-truncate, [data-clip-ok]')) return true;
      const children = Array.from(node.children);
      return children.length > 0
        && children.every((c) => c.matches('app-truncate, [data-clip-ok]'));
    };
    const edge = el.getBoundingClientRect().right;
    // Every culprit, not the first one. Naming one element per run turned a
    // single overhang into three rounds of fix, push and wait, each round
    // revealing the next thing past the edge.
    const blamed = [];
    for (const child of el.querySelectorAll('*')) {
      if (deliberate(child)) continue;
      const rect = child.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      // An element that keeps its geometry while invisible is not content a
      // reader is being denied: the block tooltip parks itself hidden at its
      // last position between hovers, and its box sticking past an edge hides
      // nothing anyone could see. The same reasoning as the zero-size check,
      // one visibility state along.
      if (getComputedStyle(child).visibility === 'hidden') continue;
      if (rect.right > edge + 2) {
        blamed.push(describe(child));
        if (blamed.length >= 3) break;
      }
    }
    if (!blamed.length) continue;
    clippers.push(
      `${describe(el)} hides ${round(hidden)}px of its content sideways with no way to reach it`
      + ` (${blamed.join(', ')} reach past its edge)`,
    );
    if (clippers.length >= 6) break;
  }

  // --- Fields that open a keyboard ----------------------------------------
  const smallFields = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select')) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < fieldFloor) {
      smallFields.push(`${describe(el)} computes ${round(size)}px`);
    }
  }

  // --- Touch targets -------------------------------------------------------
  //
  // Measured on what is painted, not on what the stylesheet asks for, so a
  // control shrunk by its container is caught the same as one declared too
  // small. Anything invisible, off-canvas or inside a closed menu is skipped:
  // it is not a target until it can be hit.
  //
  // Two tiers, because there are two different rules and collapsing them gives
  // the wrong answer in both directions.
  //
  // The first is WCAG 2.2 AA target size, which is 24 by 24 with a spacing
  // exception: an undersized target still passes if nothing else is within a
  // 24px circle centred on it. That exception is not a loophole, it is the
  // substance of the rule. What makes a small target unusable is hitting the
  // wrong one, and an isolated small link with nothing near it is not that.
  // Enforcing 24 without the exception would demand that every figure in a
  // dense financial table be spaced like a button, which would destroy the
  // comparison the table exists for.
  //
  // The second is the platform floor of 44, which Apple and Android both ask
  // for, and it is applied to the controls a thumb reaches for repeatedly or
  // under pressure: everything in the application shell, everything in
  // pagination, and anything appearing three or more times identically, which
  // is what a repeated control looks like from here.
  const targetsBelowWcag = [];
  const targetsBelowPlatform = [];
  const seenTargets = new Set();

  // What a closed <details> folds away still reports a full box, laid out over
  // whatever follows it. Only its own summary can be seen or tapped.
  const foldedAway = (el) => {
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) {
      if (!d.open && !d.querySelector(':scope > summary')?.contains(el)) return true;
    }
    return false;
  };

  const candidates = Array.from(
    document.querySelectorAll('a[href], button, [role=button], input[type=checkbox], input[type=radio], summary'),
  ).filter((el) => {
    if (foldedAway(el)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    if (rect.bottom < 0 || rect.top > window.innerHeight * 4) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  });

  // How many times each control shape appears. A signature is the tag and its
  // classes, which is what makes one row of a list look like every other row.
  const signatures = new Map();
  const signatureOf = (el) => `${el.tagName}.${typeof el.className === 'string' ? el.className.trim() : ''}`;
  for (const el of candidates) {
    const s = signatureOf(el);
    signatures.set(s, (signatures.get(s) || 0) + 1);
  }

  const boxes = candidates.map((el) => ({ el, rect: el.getBoundingClientRect() }));

  for (const { el, rect } of boxes) {
    const min = Math.min(rect.width, rect.height);

    // Inline links inside running text are exempt, and deliberately so: WCAG
    // 2.2 exempts them because enlarging a word inside a sentence would break
    // the sentence, and the same word is reachable by keyboard and by the
    // browser's own link controls. Only for a link whose parent really is a
    // run of text longer than the link itself.
    const parent = el.parentElement;
    const inSentence = el.tagName === 'A' && parent
      && /^(P|LI|TD|SPAN|DIV|H1|H2|H3|H4|H5|H6)$/.test(parent.tagName)
      && (parent.textContent || '').trim().length > (el.textContent || '').trim().length + 12;
    if (inSentence) continue;

    // A checkbox's associated labels also activate it, whether wrapping the
    // input or naming it with `for`. Measuring the 18px box and calling it
    // too small describes markup rather than the target, and the fix it asks
    // for, a giant checkbox beside its text, is worse than what is there.
    const labels = el.type === 'checkbox' || el.type === 'radio' ? Array.from(el.labels || []) : [];
    const effective = labels.reduce((largest, label) => {
      const lr = label.getBoundingClientRect();
      if (lr.width === 0 || lr.height === 0) return largest;
      // Invisible or inert label boxes do not enlarge the actual tap target.
      for (let ancestor = label; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
          || style.opacity === '0' || ancestor.hasAttribute('inert')) return largest;
      }
      if (getComputedStyle(label).pointerEvents === 'none') return largest;
      return Math.max(largest, Math.min(lr.width, lr.height));
    }, min);

    const key = `${describe(el)}@${round(rect.width)}x${round(rect.height)}`;

    // Tier one. Under 24 and crowded, which is the combination the rule is
    // about.
    if (effective < 24) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const crowded = boxes.some(({ el: other, rect: o }) => {
        if (other === el || el.contains(other) || other.contains(el)) return false;
        // Closest point of the other target to this one's centre, against the
        // 12px radius of a 24px circle.
        const dx = Math.max(o.left - cx, 0, cx - o.right);
        const dy = Math.max(o.top - cy, 0, cy - o.bottom);
        return Math.hypot(dx, dy) < 12;
      });
      if (crowded && !seenTargets.has(`wcag:${key}`)) {
        seenTargets.add(`wcag:${key}`);
        targetsBelowWcag.push(key);
      }
      continue;
    }

    // Tier two.
    if (effective >= touchFloor) continue;
    const isShell = Boolean(el.closest('.site-header, .primary-nav, .pagination, app-search-form, .chain-menu'));
    const isRepeated = (signatures.get(signatureOf(el)) || 0) >= 3;
    if (!isShell && !isRepeated) continue;
    if (seenTargets.has(`platform:${key}`)) continue;
    seenTargets.add(`platform:${key}`);
    targetsBelowPlatform.push(`${key}${isShell ? ' (shell)' : ' (repeated)'}`);
  }

  // --- What the fixed layers cover ----------------------------------------
  const bar = document.querySelector('.primary-nav');
  const barRect = bar ? bar.getBoundingClientRect() : null;
  const barIsFixed = bar ? getComputedStyle(bar).position === 'fixed' : false;
  const header = document.querySelector('.site-header');
  const headerRect = header ? header.getBoundingClientRect() : null;

  // The last thing on the page has to be reachable. Scroll to the bottom and
  // ask whether the final piece of real content is above the bar or behind it.
  // This is the check that "padding-bottom: 68px" was silently failing on a
  // phone with a home indicator, where the bar is taller than the number.
  //
  // Settling matters here more than anywhere else in this probe. Scrolling to
  // the bottom is what makes a page load whatever it was deferring until it
  // was scrolled to, and an image without dimensions finishes arriving at
  // about the same moment. Measuring straight after the scroll measures the
  // page mid-layout: the bottom moves underneath the measurement, and the
  // answer depends on how fast the machine is. That produced a finding on a
  // Linux runner that no amount of looking could reproduce on a faster
  // workstation, which is the signature of a race rather than a defect.
  //
  // So: scroll, let the page finish, scroll again in case finishing moved the
  // bottom, and only then measure.
  for (let settle = 0; settle < 3; settle++) {
    const before = document.body.scrollHeight;
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((done) => setTimeout(done, 220));
    if (document.body.scrollHeight === before) break;
  }
  // Then prove it is the bottom, in the same breath as measuring it. Content
  // that arrives after the scroll leaves the window partway up a longer page,
  // where any row can happen to cross the bar. Run 51465158556 failed on that:
  // the placeholders were 1822px tall, the rows arrived two frames later, and a
  // row 869px clear of the bar was reported 5.86px under it.
  const scroller = document.scrollingElement || document.documentElement;
  const fromEnd = () => scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
  let reachedEnd = false;
  for (let attempt = 0; attempt < 25 && !reachedEnd; attempt++) {
    if (attempt > 0) await new Promise((done) => setTimeout(done, 200));
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    reachedEnd = fromEnd() <= 1;
  }
  const atBottom = { hidden: [], reachedEnd, barTop: barIsFixed && barRect ? round(barRect.top) : null };
  if (reachedEnd && barIsFixed && barRect) {
    const candidates = document.querySelectorAll('main a[href], main button, main td, main p, main h2, main h3');
    for (const el of candidates) {
      // What a closed <details> holds has a place in current browsers, but nobody sees it.
      if (el.checkVisibility?.() === false) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 || rect.width === 0) continue;
      if (rect.top >= window.innerHeight || rect.bottom <= 0) continue;
      // More than a hairline of it under the bar. A one-pixel overlap is a
      // rounding artefact, not content nobody can read.
      if (rect.bottom > barRect.top + 2 && rect.top < barRect.top) {
        // Say which kind it is. A flow element under the bar means the page
        // reserved too little room; a pinned one means something is positioned
        // over the bar and the reservation was never going to reach it. Those
        // are different faults with different fixes, and the message used to
        // leave a reader to work out which by hand.
        let anc = el;
        let pinned = null;
        while (anc && anc !== document.body) {
          const pos = getComputedStyle(anc).position;
          if (pos === 'fixed' || pos === 'sticky') { pinned = `${describe(anc)} is ${pos}`; break; }
          anc = anc.parentElement;
        }
        atBottom.hidden.push(
          `${describe(el)} runs ${round(rect.bottom - barRect.top)}px under the bar`
          + (pinned ? ` (pinned: ${pinned})` : ' (in flow)'),
        );
        if (atBottom.hidden.length >= 6) break;
      }
    }
  }
  window.scrollTo(0, 0);

  // --- Safe areas ----------------------------------------------------------
  //
  // Read as computed padding rather than as the presence of an env() in the
  // stylesheet. A rule that mentions env() and is then overridden by a later
  // one still mentions env(); what matters is whether the painted element
  // actually reserved the room.
  const insets = {
    top: getComputedStyle(doc).getPropertyValue('--u-safe-top').trim(),
    bottom: getComputedStyle(doc).getPropertyValue('--u-safe-bottom').trim(),
    left: getComputedStyle(doc).getPropertyValue('--u-safe-left').trim(),
    right: getComputedStyle(doc).getPropertyValue('--u-safe-right').trim(),
  };
  const chrome = {
    headerPadTop: header ? round(parseFloat(getComputedStyle(header).paddingTop)) : null,
    barPadBottom: bar ? round(parseFloat(getComputedStyle(bar).paddingBottom)) : null,
    barPadLeft: bar ? round(parseFloat(getComputedStyle(bar).paddingLeft)) : null,
    barPadRight: bar ? round(parseFloat(getComputedStyle(bar).paddingRight)) : null,
    headerBottom: headerRect ? round(headerRect.bottom) : null,
  };

  // --- Open surfaces -------------------------------------------------------
  //
  // A menu that is taller than the window is a menu whose last option cannot
  // be chosen, because a positioned surface does not scroll with the page.
  const overflowingSurfaces = [];
  for (const el of document.querySelectorAll('.dropdown-menu.show, .dropdown-menu[style*="transform"], [role=dialog], [role=listbox]')) {
    const rect = el.getBoundingClientRect();
    if (rect.height === 0) continue;
    const style = getComputedStyle(el);
    const scrolls = style.overflowY === 'auto' || style.overflowY === 'scroll';
    if (rect.height > window.innerHeight && !scrolls) {
      overflowingSurfaces.push(`${describe(el)} is ${round(rect.height)}px tall in a ${window.innerHeight}px window and does not scroll`);
    }
    if (rect.bottom > window.innerHeight + 1 && !scrolls) {
      overflowingSurfaces.push(`${describe(el)} ends ${round(rect.bottom - window.innerHeight)}px below the window`);
    }
    if (rect.right > viewportWidth + 1 || rect.left < -1) {
      overflowingSurfaces.push(`${describe(el)} runs outside the window sideways`);
    }
  }

  // --- The bottom bar's own state -----------------------------------------
  const navList = document.querySelector('.nav-list');
  const nav = navList
    ? {
        scrolls: navList.scrollWidth - navList.clientWidth > 1,
        scrollLeft: round(navList.scrollLeft),
        // Where the current destination sits inside the scroller. A bar
        // scrolled to its left end while the active destination is off the
        // right edge is a bar that disagrees with the page about where the
        // visitor is.
        activeVisible: (() => {
          // A destination folded into More is display:none and measures as a
          // zero box at the origin; the visible active item is what the bar says.
          const active = Array.from(navList.querySelectorAll('.nav-item.active')).find((el) => el.getClientRects().length > 0);
          if (!active) return null;
          const a = active.getBoundingClientRect();
          const l = navList.getBoundingClientRect();
          return a.left >= l.left - 1 && a.right <= l.right + 1;
        })(),
        hasActive: Array.from(navList.querySelectorAll('.nav-item.active')).some((el) => el.getClientRects().length > 0),
        // The scroll affordance. Painted as background layers rather than as
        // an element, so it is read off the computed style.
        affordance: getComputedStyle(navList).backgroundImage !== 'none',
      }
    : null;

  return {
    overflowBy, viewportWidth, culprits, scrollers, clippers, smallFields,
    targetsBelowWcag, targetsBelowPlatform,
    atBottom, insets, chrome, overflowingSurfaces, nav,
    innerHeight: window.innerHeight,
    docHeight: document.body.scrollHeight,
    // The app never started if this is missing, and an empty page passes
    // every check below.
    drawn: Boolean(document.querySelector('main')?.innerText.trim()),
  };
}

/**
 * Where the focus ring ends up.
 *
 * Run separately from the snapshot above because it has to move focus, and
 * moving focus changes the page.
 *
 * Two outcomes, because WCAG 2.2 draws the line in two places and this product
 * is held to the AA one. `hidden` is a focused control resting entirely behind
 * a fixed layer, which is SC 2.4.11 Focus Not Obscured (Minimum), an AA
 * failure, and in use is worse than the rule sounds: the visitor has no way to
 * tell that anything happened at all. That is what fails a run, on every
 * engine. It is also what this found in the first place, on every phone width,
 * where tabbing near the bottom of a page put the link exactly behind the bar.
 *
 * `grazed` is a control that is partly visible and partly under a layer. That
 * is the AAA rule, SC 2.4.12, and the stylesheet aims for it: `scroll-padding`
 * on the scroller and `scroll-margin` on the targets together place a focused
 * control clear of both layers. Chromium and WebKit honour that and report
 * none. Firefox does not re-scroll an element that is already partly in view,
 * so it reports some, and its own behaviour is compliant with the level this
 * product is held to. So they are counted and printed every run and do not
 * fail it, rather than being dropped, which would leave nobody able to see the
 * difference between the engines at all.
 */
async function focusWalk(page, steps) {
  return page.evaluate(async (limit) => {
    const round = (n) => Math.round(n * 100) / 100;
    const header = document.querySelector('.site-header');
    const bar = document.querySelector('.primary-nav');
    const barFixed = bar && getComputedStyle(bar).position === 'fixed';
    const headerSticky = header && ['sticky', 'fixed'].includes(getComputedStyle(header).position);
    const hidden = [];
    const grazed = [];
    const focusables = Array.from(
      document.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      // A control inside the header is not obscured by the header, and a
      // destination inside the bottom bar is not obscured by the bottom bar.
      // Measuring them against the layer they are part of reported the search
      // field as hidden behind the search field's own header, which is both
      // false and loud enough to bury the real findings underneath it.
      if (header && header.contains(el)) return false;
      if (bar && bar.contains(el)) return false;
      return true;
    }).slice(0, limit);

    for (const el of focusables) {
      el.focus({ preventScroll: false });
      if (document.activeElement !== el) continue;
      // Give the browser its own scroll-into-view a frame to happen, which is
      // the behaviour scroll-padding modifies and therefore the behaviour
      // being tested.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const rect = el.getBoundingClientRect();
      if (rect.height === 0) continue;
      const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`;
      const headerBottom = headerSticky ? header.getBoundingClientRect().bottom : 0;
      const barTop = barFixed ? bar.getBoundingClientRect().top : window.innerHeight;
      // The room a focused thing can be scrolled into. An element taller than
      // this cannot avoid touching a layer no matter where it is scrolled to,
      // and WCAG 2.2 AA asks that the focused element not be entirely hidden,
      // not that it never touch anything. Failing a tall panel for overlapping
      // by fifty pixels describes arithmetic rather than a problem, and it
      // would bury the case the rule is about: a small control resting wholly
      // behind the bar, which is what this found on every phone width.
      const room = barTop - headerBottom;
      const fits = rect.height <= room;

      if (barFixed) {
        const b = bar.getBoundingClientRect();
        if (rect.top >= b.top - 2) {
          hidden.push(`${name} rests entirely behind the bottom bar`);
          continue;
        }
        // The second bound matters: an element scrolled entirely below the bar
        // is off screen, not obscured by it, and reporting it as overlapping
        // describes where the page is scrolled rather than anything about the
        // layer.
        if (fits && rect.bottom > b.top + 2 && rect.top < b.bottom) {
          grazed.push(`${name} overlaps the bottom bar by ${round(rect.bottom - b.top)}px`);
          continue;
        }
      }
      if (headerSticky) {
        const h = header.getBoundingClientRect();
        if (rect.bottom <= h.bottom + 2) {
          hidden.push(`${name} rests entirely behind the header`);
        } else if (fits && rect.top < h.bottom - 2 && rect.bottom > h.top) {
          grazed.push(`${name} overlaps the header by ${round(h.bottom - rect.top)}px`);
        }
      }
    }
    return { hidden: hidden.slice(0, 8), grazed: grazed.slice(0, 8) };
  }, steps);
}

/** Takes one slice of a route list, as i/n counted from one. */
function shardRoutes(list, spec) {
  if (!spec) return list;
  const [indexText, countText] = String(spec).split('/');
  const index = Number(indexText);
  const count = Number(countText);
  if (!Number.isInteger(index) || !Number.isInteger(count) || count < 1 || index < 1 || index > count) {
    throw new Error("--shard wants i/n with 1 <= i <= n, got " + spec);
  }
  return list.filter((_, position) => position % count === index - 1);
}

/** Navigates, and gives one second attempt before reporting a timeout.
 *
 * The second attempt gets its own tab. Navigating again in a tab whose first
 * document is still on its way trips an assertion inside Playwright's WebKit
 * driver, which ends the process and loses the shard. Returns the tab in use.
 */
async function gotoWithOneRetry(page, url) {
  // Firefox can lose the event that `goto` waits for: see open-page.mjs.
  const open = () => (ENGINE_NAME === 'firefox' ? gotoRead(page, url, 45_000)
    : page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 }));
  let requests = watchNextPage(page);
  try {
    await open();
  } catch (error) {
    if (error?.name !== 'TimeoutError') throw error;
    console.log(`second attempt: ${url}`);
    const stalled = page;
    page = await stalled.context().newPage();
    await stalled.close().catch(() => undefined);
    requests = watchNextPage(page);
    await open();
  }
  return { page, requests };
}

async function run() {
  mkdirSync(OUT, { recursive: true });

  const selected = ROUTES.filter((r) => MOBILE_ROUTE_IDS.includes(r.id));
  if (selected.length !== MOBILE_ROUTE_IDS.length) {
    const missing = MOBILE_ROUTE_IDS.filter((id) => !selected.some((r) => r.id === id));
    throw new Error(`these route ids are not in the shared route list: ${missing.join(', ')}`);
  }

  // The same slice capture.mjs takes, for the same reason: this walks the
  // shared route list, which grew from thirty-two entries to two hundred and
  // forty-four, and one serial pass over it no longer finishes inside the job
  // that runs it. Slicing by position keeps a route in one shard only.
  const routes = shardRoutes(selected, args.shard);
  const viewports = args.viewports
    ? VIEWPORTS.filter((v) => selectIds('viewports', args.viewports, VIEWPORTS.map((view) => view.id)).includes(v.id))
    : VIEWPORTS;

  // The same guard the matrix uses. A run against a blank page or against
  // something else that happens to be on the port reports no failures at all,
  // which reads exactly like success.
  const probe = await fetch(BASE, { redirect: 'follow' }).catch((e) => {
    throw new Error(`cannot reach ${BASE}: ${e.message}`);
  });
  if (!probe.ok) throw new Error(`${BASE} answered ${probe.status}`);
  const html = await probe.text();
  if (!/<title>[^<]*Universe Explorer/i.test(html)) {
    throw new Error(`${BASE} is not serving Universe Explorer`);
  }
  const build = (html.match(/main\.([a-f0-9]{8,})\.js/) || [, 'unknown'])[1];

  // The viewport meta is a single line that decides whether the safe-area rules
  // in the stylesheet can do anything at all, and whether the visitor is
  // allowed to zoom. Both have been wrong here before, and neither shows up in
  // a screenshot.
  const meta = (html.match(/<meta[^>]+name=["']viewport["'][^>]*>/i) || [''])[0];
  if (!/viewport-fit\s*=\s*cover/i.test(meta)) {
    fail('viewport', 'the viewport meta does not ask for viewport-fit=cover, so safe-area insets are all zero and the shell cannot reach the edges of the screen');
  } else {
    pass('viewport', 'viewport-fit=cover is asked for');
  }
  if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*(1|1\.0)\b/i.test(meta)) {
    fail('viewport', 'the viewport meta disables zoom, which takes the page away from everyone who enlarges it to read');
  } else {
    pass('viewport', 'zoom is not restricted');
  }

  const report = [];
  const cases = viewports.flatMap((viewport) => routes
    .filter((route) => isMeasured(route, viewport))
    .map((route) => ({ route: route.id, viewport: viewport.id, status: 'not-measured' })));
  const casesByScope = new Map(cases.map((entry) => [`${entry.route}@${entry.viewport}`, entry]));
  const writeReport = () => writeFileSync(join(OUT, 'mobile-report.json'), JSON.stringify({
    base: BASE, browser: ENGINE_NAME, build, report, findings, grazes, passes, turns,
    executionComplete: cases.every((entry) => entry.status === 'measured'), cases,
  }, null, 2));
  writeReport();

  try {
    for (const viewport of viewports) {
      // Contexts were already independent between viewports. Bound the engine's
      // lifetime to the same interval, with one browser and one page at a time.
      let browser;
      let started;
      let context;
      let page;
      // Firefox measured the page before in this tab. It is closed only once the
      // next tab is open: closed first, the new tab often never sent a request.
      let finished;
      console.log(`[${ENGINE_NAME}] Starting viewport ${viewport.id}`);
      const openBrowser = async () => {
        page = undefined;
        finished = undefined;
        started = await startBrowser(() => BROWSER.launch(mobileBrowserLaunchOptions(BROWSER, ENGINE_NAME, args.executable)));
        browser = started.browser;
        liveBrowser = browser;
        context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: 1,
          serviceWorkers: 'block',
          // Emulate the device, not just its size.
          //
          // `hasTouch` alone delivers touch events and leaves the CSS pointer
          // reporting `fine`, so every `@media (pointer: coarse)` rule in the
          // product went unexercised here while appearing to be covered. That is
          // the worst kind of gap: a run that is green about rules it never ran.
          // `isMobile` is what makes Chromium report a coarse pointer and no hover,
          // which is the environment those rules are written for.
          hasTouch: viewport.compact && CAN_EMULATE_MOBILE,
          ...(CAN_EMULATE_MOBILE ? { isMobile: viewport.compact } : {}),
          ...(viewport.compact && CAN_EMULATE_MOBILE ? { userAgent: devices['Pixel 7']?.userAgent } : {}),
        });
        await installFixtures(context, 'populated');
        if (ENGINE_NAME === 'webkit') await allowPlainHttp(context, BASE);

        // A cutout the browser cannot supply.
        //
        // Headless Chromium has no notch, so env(safe-area-inset-*) is zero
        // everywhere and every safe-area rule in the product is exercised with the
        // one value that makes it a no-op. Overriding the four custom properties
        // gives the layout real numbers to reserve room for, which is the thing
        // worth testing: whether the bar moves clear of a home indicator, not
        // whether env() parses.
        if (viewport.insets) {
          const { top, bottom, left, right } = viewport.insets;
          await context.addInitScript(([t, b, l, r]) => {
            const style = document.createElement('style');
            style.textContent = `:root{--u-safe-top:${t}px;--u-safe-bottom:${b}px;--u-safe-left:${l}px;--u-safe-right:${r}px;}`;
            const attach = () => document.head?.appendChild(style);
            if (document.head) attach();
            else document.addEventListener('DOMContentLoaded', attach, { once: true });
          }, [top, bottom, left, right]);
        }
      };
      try {
        await openBrowser();

        // A case the browser itself lost goes back in once, right after itself.
        const queue = routes.map((route) => ({ route }));
        for (const entry of queue) {
          const { route, losses } = entry;
          // The second tier. A route outside the full sweep is measured at the
          // three narrow windows only; asking for a viewport explicitly overrides
          // the tiering, because a run with --viewports is someone chasing one
          // thing and it should measure exactly what was asked for.
          if (!isMeasured(route, viewport)) {
            continue;
          }
          const scope = `${route.id}@${viewport.id}`;
          const measurement = casesByScope.get(scope);
          measurement.status = 'incomplete';
          measurement.phase = page ? 'session-reset' : 'page-creation';
          console.log(`[${ENGINE_NAME}] Measuring ${scope}`);
          const before = [findings.length, passes.length, grazes.length, report.length, turns.length];
          // A document asked for after this page's own navigation finished means
          // the page threw itself away under whoever was reading it.
          const reloads = [];
          const watchReloads = (request) => {
            if (request.isNavigationRequest() && request.frame() === page.mainFrame()) reloads.push(request.url());
          };
          const answered = watchCase({ scope, engine: ENGINE_NAME, kill: started.kill });
          try {
            if (page && !page.isClosed()) {
              // A fresh tab had empty session storage, while local storage and
              // cookies already belonged to the shared viewport context.
              // A failed reset must leave this case incomplete; measuring with
              // a prior route's session could hide its initial loading state.
              if (page.url() !== 'about:blank') await page.evaluate(() => sessionStorage.clear());
              // Force a new document even when two route URLs differ only by
              // their hash. Keep the single tab and its viewport alive.
              await page.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 45_000 });
            } else {
              page = await context.newPage();
              await finished?.close();
              finished = undefined;
            }
            measurement.phase = 'navigation';
            // One retry, at the same budget, before a navigation is called a failure.
            //
            // A single timeout here is not evidence about the page. Firefox timed out
            // once on home at tablet-768 and, on the next run of the same commit
            // range, once on tx in landscape: different route, different window, same
            // budget. That is the harness, not the product, and it runs after three
            // WebKit shards have had the machine. A page that genuinely never loads
            // still fails, because it fails twice.
            const opened = await gotoWithOneRetry(page, BASE + route.path);
            page = opened.page;
            page.on('request', watchReloads);
            await waitUntilStill(page, opened.requests, ENGINE_NAME === 'firefox' ? STILL_LIMIT_SHARED_MS : 2_400);
            // On a busy machine that can still be the loading placeholders, and
            // measuring those says nothing about the page. This only ever waits
            // longer: a page still loading afterwards is measured as it stands,
            // and named, so it is not mistaken for one that was read in full.
            // Asked from out here, because waitForFunction polls with eval, which
            // the site's own content policy refuses.
            // An empty page is loading too: the site's own script has not drawn
            // anything yet, so there is no placeholder to say so.
            const loading = () => page.evaluate(() => !document.querySelector('main')?.innerText.trim()
              || Boolean(document.querySelector('main [aria-busy="true"]')));
            const patience = Date.now() + 15_000;
            while (await loading()) {
              if (Date.now() > patience) {
                console.log(`[${ENGINE_NAME}] ${scope} was still loading when it was measured`);
                break;
              }
              await page.waitForTimeout(200);
            }

            if (route.open) {
              const control = page.locator(route.open).first();
              if (await control.count()) {
                await control.click();
                await page.waitForTimeout(400);
              }
            }

            measurement.phase = 'probe';
            const m = await page.evaluate(mobileProbe, { touchFloor: TOUCH_FLOOR, fieldFloor: FIELD_FLOOR });
            report.push({ route: route.id, viewport: viewport.id, ...m });
            measurement.phase = 'assertions';

            if (!m.drawn) fail(scope, 'the page shows nothing, so nothing on it was checked');

            // --- overflow ---
            if (m.overflowBy > 0) {
              fail(scope, `the page scrolls sideways by ${m.overflowBy}px at ${m.viewportWidth}px`
                + (m.culprits.length ? ` (${m.culprits.join('; ')})` : ''));
            }
            for (const c of m.clippers) {
              fail(scope, c);
            }
            for (const s of m.scrollers) {
              if (!s.declared) {
                fail(scope, `${s.el} scrolls sideways without saying so, so whatever is past its edge is present and unreachable`);
              } else if (!s.keyboardReachable) {
                fail(scope, `${s.el} scrolls sideways and holds nothing focusable, so a keyboard cannot reach past its edge`);
              }
            }

            // --- fields ---
            //
            // Only where a software keyboard is what opens. The desktop control
            // window is here to prove the mobile work did not regress the wide
            // layout, and a 14px field on a desktop with a mouse zooms nothing.
            if (viewport.compact) {
              for (const f of m.smallFields) {
                fail(scope, `${f}, under the ${FIELD_FLOOR}px at which iOS Safari zooms the page in on focus and leaves it zoomed`);
              }
            }

            // --- targets ---
            if (viewport.compact && m.targetsBelowWcag.length) {
              fail(scope, `${m.targetsBelowWcag.length} targets under 24px with another target inside the 24px circle around them, which is a WCAG 2.2 target-size failure: ${m.targetsBelowWcag.slice(0, 8).join(', ')}`);
            }
            if (viewport.compact && m.targetsBelowPlatform.length) {
              fail(scope, `${m.targetsBelowPlatform.length} shell or repeated controls under ${TOUCH_FLOOR}px: ${m.targetsBelowPlatform.slice(0, 8).join(', ')}`);
            }

            // --- fixed layers ---
            if (!m.atBottom.reachedEnd) {
              fail(scope, 'the page never held still long enough to reach its end, so its last content cannot be checked against the bar');
            }
            for (const h of m.atBottom.hidden) {
              fail(scope, `at the bottom of the page, ${h}`);
            }

            // --- open surfaces ---
            for (const s of m.overflowingSurfaces) {
              fail(scope, s);
            }

            // --- the bar ---
            if (viewport.compact && m.nav) {
              if (m.nav.scrolls && !m.nav.affordance) {
                fail(scope, 'the bottom bar scrolls sideways with nothing to say that it does');
              }
              if (m.nav.hasActive && m.nav.activeVisible === false) {
                fail(scope, 'the current destination is scrolled out of sight in the bottom bar, so the bar disagrees with the page about where the visitor is');
              }
            }

            // --- safe areas ---
            if (viewport.insets) {
              const { top, bottom, left, right } = viewport.insets;
              if (bottom > 0 && m.chrome.barPadBottom !== null && m.chrome.barPadBottom < bottom) {
                fail(scope, `the bottom bar reserves ${m.chrome.barPadBottom}px for a ${bottom}px home indicator, so its targets are in the gesture area`);
              }
              if (top > 0 && m.chrome.headerPadTop !== null && m.chrome.headerPadTop < top) {
                fail(scope, `the header reserves ${m.chrome.headerPadTop}px for a ${top}px cutout, so it renders underneath it`);
              }
              const side = Math.max(left, right);
              if (side > 0 && m.chrome.barPadLeft !== null && Math.max(m.chrome.barPadLeft, m.chrome.barPadRight) < side) {
                fail(scope, `the bottom bar reserves ${m.chrome.barPadLeft}px at the sides for a ${side}px cutout, so a destination sits under it in landscape`);
              }
            }

            // --- focus, on the shell routes only ---
            //
            // Walking every focusable control on a table page is hundreds of
            // focus moves and a frame apiece. The fault it looks for belongs to
            // the shell rather than to any one page, so it is measured on the
            // routes where the shell is all there is, and on the tallest and
            // shortest windows where it actually bites.
            if (viewport.compact && (route.id === 'home' || route.id === 'tx')) {
              const focus = await focusWalk(page, 60);
              for (const o of focus.hidden) {
                fail(scope, `${o}, which is a WCAG 2.2 AA focus-obscured failure`);
              }
              for (const o of focus.grazed) {
                grazes.push(`${scope}: ${o}`);
              }
            }

            // --- continuity across a rotation ---
            //
            // Rotating a phone must not be a navigation. This turns the window on
            // its side, then back, and checks that the route, the query string and
            // the reading position all survived. A shell that rebuilds itself on
            // resize loses all three, and it is invisible in a screenshot because
            // every individual frame looks correct.
            if (isTurned(route, viewport)) {
              await page.evaluate(() => window.scrollTo(0, Math.min(600, document.body.scrollHeight)));
              await page.waitForTimeout(250);
              const { before, after, moved, zoomed } = await rotateAndBack(page, viewport);
              turns.push({ route: route.id, viewport: viewport.id, position: zoomed ? 'not judged' : 'judged' });
              if (before.url !== after.url) {
                fail(scope, `rotating the device navigated from ${before.url} to ${after.url}`);
              } else if (zoomed) {
                pass(scope, 'a rotation and a rotation back keep the route; the engine changed its zoom, so the reading position was not judged');
              } else if (moved > Math.max(200, viewport.height * 0.5)) {
                fail(scope, `rotating the device moved the reading position by ${moved}px (scrolled from ${before.y} to ${after.y})`);
              } else {
                pass(scope, 'a rotation and a rotation back keep the route and the reading position');
              }
            }
            if (reloads.length) {
              fail(scope, `the page loaded itself again while it was being read (${reloads[0]})`);
            }
            measurement.status = 'measured';
            measurement.phase = 'complete';
            delete measurement.error;
          } catch (thrown) {
            answered();
            const error = namedAfterCrash(thrown, browser);
            measurement.error = String(error).slice(0, 500);
            // Losing the browser says nothing about the page, and one lost
            // browser used to take every later window size with it. Measure the
            // case again in a new browser. A page that breaks the browser still
            // fails, because it does it twice, and a page that reloaded itself
            // is never given the second reading.
            const again = afterLostBrowser({ phase: measurement.phase, reloads: reloads.length, error, losses });
            if (again) {
              console.log(`[${ENGINE_NAME}] The browser was lost during ${measurement.phase} of ${scope}; measuring it again in a new one${again.wait ? ` in ${again.wait / 1000} s (empty tab lost ${again.losses.empty} of 3)` : ''}`);
              [findings, passes, grazes, report, turns].forEach((list, index) => { list.length = before[index]; });
              queue.splice(queue.indexOf(entry) + 1, 0, { route, losses: again.losses });
              await started.end();
              await new Promise((done) => setTimeout(done, again.wait));
              await openBrowser();
              continue;
            }
            if (reloads.length) {
              fail(scope, `the page loaded itself again while it was being read (${reloads[0]})`);
            }
            // Long enough for the reason: a click that waited 30 s was cut off just
            // before the line that says what it waited for.
            fail(scope, `could not be measured: ${String(error).slice(0, 1500)}`);
            if (!browser.isConnected() || /ERR_CONNECTION_REFUSED|ECONNREFUSED|Target page, context or browser has been closed/.test(String(error))) {
              console.error(`\nMeasurement stopped at ${scope}. The report preserves prior results and identifies all unfinished cases.`);
              throw error;
            }
          } finally {
            answered();
            page?.off('request', watchReloads);
            writeReport();
            if (!REUSE_PAGE && page) {
              finished = page;
              page = undefined;
            }
          }
        }
      } finally {
        // A browser whose page has crashed may never answer a close.
        const within = (closing) => Promise.race([closing, new Promise((done) => { setTimeout(done, 15_000).unref(); })]);
        try {
          await within(page?.close());
        } finally {
          await within(context?.close().catch(() => undefined));
          await started?.end();
          writeReport();
        }
      }
    }
  } catch (error) {
    fail('runner', `run incomplete: ${String(error).slice(0, 200)}`);
    throw error;
  } finally {
    writeReport();
  }

  const due = viewports.flatMap((viewport) => routes
    .filter((route) => isMeasured(route, viewport) && isTurned(route, viewport))
    .map((route) => `${route.id}@${viewport.id}`));
  for (const scope of missingTurns(due, turns)) fail(scope, 'the page was to be turned on its side and was not');
  writeReport();

  console.log(`\nMobile gate, build ${build}`);
  console.log(`${routes.length} routes across ${viewports.length} window sizes, ${report.length} measured pages\n`);
  if (due.length) {
    const judged = turns.filter((turn) => turn.position === 'judged').length;
    console.log(`-- ${turns.length} of ${due.length} turns made, reading position judged on ${judged}, NOT judged on ${turns.length - judged} --\n`);
  }
  const passed = passes.filter((p) => !p.endsWith('was not judged'));
  if (passed.length) {
    console.log(`-- ${passed.length} checks with something to say that passed --`);
    for (const p of passed.slice(0, 12)) console.log(`  ${p}`);
    console.log('');
  }
  if (grazes.length) {
    // Printed every run, never suppressed. This is the difference between the
    // engines, and a reader who cannot see it cannot judge it.
    console.log(`-- ${grazes.length} focused controls landing partly under a fixed layer --`);
    console.log('   AA asks that focus not be entirely hidden, which holds everywhere. This is the');
    console.log('   AAA rule, and it is where the engines differ on re-scrolling something already');
    console.log('   partly in view.');
    for (const g of grazes.slice(0, 20)) console.log(`  ${g}`);
    if (grazes.length > 20) console.log(`  ... and ${grazes.length - 20} more, see the report`);
    console.log('');
  }
  if (findings.length) {
    console.log(`-- ${findings.length} failures --`);
    for (const f of findings) console.log(`  ${f}`);
    console.log('');
    process.exit(1);
  }
  console.log('No mobile failures.\n');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  handleStrayErrors({ browser: () => liveBrowser, engine: ENGINE_NAME });
  run().catch((e) => { console.error(e); process.exit(1); });
}

export { VIEWPORTS, TOUCH_FLOOR, FIELD_FLOOR, focusWalk, mobileProbe, mobileBrowserLaunchOptions };
