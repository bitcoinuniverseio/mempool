/**
 * Regression fixtures for the mobile gate, using a caller-owned Playwright page.
 * This module launches no browser or server. The caller can pass an older probe
 * to prove these fixtures reject the regression before checking the current one.
 * The supplied page is replaced with a local fixture document.
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { mobileProbe, TOUCH_FLOOR, FIELD_FLOOR, mobileBrowserLaunchOptions, rotateAndBack } from './mobile-check.mjs';
import { isWebKitDriverCrash } from './stray-errors.mjs';

export async function runMobileProbeRegressions(page, { probe = mobileProbe } = {}) {
  await page.setContent(`<!doctype html><html><head><style>
    body { margin: 8px; font: 16px sans-serif; }
    .scroll { width: 120px; max-width: 100%; height: 48px; overflow-x: auto; margin: 8px 0; }
    .wide { width: 400px; height: 24px; }
    pre { white-space: pre; }
    .control-row { min-height: 50px; }
    .probe-checkbox { appearance: none; display: inline-block; box-sizing: border-box; width: 28px; height: 28px; margin: 0; border: 1px solid; vertical-align: middle; }
    label { display: inline-flex; align-items: center; width: 120px; height: 44px; vertical-align: middle; }
  </style></head><body><main>
    <div id="bare-table" class="scroll table-responsive"><div class="wide">Table content</div></div>
    <pre id="bare-pre" class="scroll">Long code sample that remains wider than its containing region.</pre>
    <div class="table-responsive"><div id="nested-scroll" class="scroll"><div class="wide">Nested scroll content</div></div></div>
    <div id="role-only" class="scroll" role="region" aria-label="Missing keyboard focus"><div class="wide">Table content</div></div>
    <div id="named-table" class="scroll table-responsive" tabindex="0" role="region" aria-label="Transactions, scroll horizontally"><div class="wide">Table content</div></div>
    <pre id="named-pre" class="scroll" tabindex="0" role="region" aria-label="Code sample, scroll horizontally">Long code sample that remains wider than its containing region.</pre>
    <div class="control-row"><input id="no-label" class="probe-checkbox" type="checkbox"></div>
    <div class="control-row"><input id="explicit-label" class="probe-checkbox" type="checkbox"><label for="explicit-label">Visible label</label></div>
    <div class="control-row"><label><input id="implicit-label" class="probe-checkbox" type="checkbox">Wrapped label</label></div>
    <div class="control-row"><input id="display-none-label" class="probe-checkbox" type="checkbox"><label for="display-none-label" style="display:none">Hidden label</label></div>
    <div class="control-row"><input id="visibility-hidden-label" class="probe-checkbox" type="checkbox"><label for="visibility-hidden-label" style="visibility:hidden">Hidden label</label></div>
    <div class="control-row"><input id="opacity-zero-label" class="probe-checkbox" type="checkbox"><label for="opacity-zero-label" style="opacity:0">Hidden label</label></div>
    <div class="control-row"><input id="hidden-parent-label" class="probe-checkbox" type="checkbox"><span style="opacity:0"><label for="hidden-parent-label">Hidden parent</label></span></div>
    <div class="control-row"><input id="inert-label" class="probe-checkbox" type="checkbox"><span inert><label for="inert-label">Inert label</label></span></div>
    <div class="control-row"><input id="pointer-none-label" class="probe-checkbox" type="checkbox"><label for="pointer-none-label" style="pointer-events:none">Untappable label</label></div>
    <div class="control-row"><input id="zero-size-label" class="probe-checkbox" type="checkbox"><label for="zero-size-label" style="width:0;height:0;overflow:hidden">Zero size</label></div>
    <div class="control-row"><input id="unassociated-label" class="probe-checkbox" type="checkbox"><label for="missing-input">Unrelated label</label></div>
    <div class="control-row"><input id="multiple-labels" class="probe-checkbox" type="checkbox"><label for="multiple-labels" style="display:none">Hidden first label</label><label for="multiple-labels">Visible second label</label></div>
    <div class="control-row"><input id="large-input" class="probe-checkbox" type="checkbox" style="width:44px;height:44px"><label for="large-input" style="width:12px;height:12px">Small</label></div>
  </main></body></html>`, { waitUntil: 'domcontentloaded' });

  const result = await page.evaluate(probe, { touchFloor: TOUCH_FLOOR, fieldFloor: FIELD_FLOOR });
  const checks = [];
  const check = (name, passed, actual) => checks.push({ name, passed: Boolean(passed), actual });
  for (const [id, declared, keyboardReachable] of [
    ['bare-table', false, false],
    ['bare-pre', false, false],
    ['nested-scroll', false, false],
    ['role-only', true, false],
    ['named-table', true, true],
    ['named-pre', true, true],
  ]) {
    const seen = result.scrollers.find(scroller => scroller.el.includes(`#${id}.`));
    check(`${id}: declaration and keyboard access`,
      seen?.declared === declared && seen?.keyboardReachable === keyboardReachable, seen ?? null);
  }
  for (const id of ['no-label', 'display-none-label', 'visibility-hidden-label', 'opacity-zero-label',
    'hidden-parent-label', 'inert-label', 'pointer-none-label', 'zero-size-label', 'unassociated-label']) {
    check(`${id}: missing or unusable label cannot enlarge target`,
      result.targetsBelowPlatform.some(target => target.includes(`#${id}.`)), result.targetsBelowPlatform.filter(target => target.includes(`#${id}.`)));
  }
  for (const id of ['explicit-label', 'implicit-label', 'multiple-labels', 'large-input']) {
    const failures = [...result.targetsBelowPlatform, ...result.targetsBelowWcag].filter(target => target.includes(`#${id}.`));
    check(`${id}: usable target retains its full size`, failures.length === 0, failures);
  }

  // Prove the annotation pattern actually accepts keyboard panning in the DOM.
  for (const id of ['named-table', 'named-pre']) {
    await page.locator(`#${id}`).focus();
    await page.keyboard.press('ArrowRight');
    const panned = await page.waitForFunction(target => document.getElementById(target).scrollLeft > 0, id, { timeout: 1500 })
      .then(() => true, () => false);
    check(`${id}: ArrowRight pans the focused region`, panned,
      await page.locator(`#${id}`).evaluate(element => ({ focused: document.activeElement === element, scrollLeft: element.scrollLeft })));
  }
  // Rows that replace shorter placeholders just after the scroll to the end.
  // The page is sound, and a row that is really covered must still be caught.
  for (const [name, reserved, covered] of [['clear of the bar', 160, false], ['under the bar', 0, true]]) {
    await page.goto('about:blank');
    await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
      body { margin: 0; font: 16px sans-serif; } main { padding-bottom: ${reserved}px; } a { display: block; height: 68px; }
      .primary-nav { position: fixed; bottom: 0; left: 0; right: 0; height: 53px; }
    </style></head><body><main><div id="late" style="height:1500px"></div></main><nav class="primary-nav"></nav><script>
      let scrolls = 0;
      const scrollTo = window.scrollTo.bind(window);
      window.scrollTo = (x, y) => {
        scrollTo(x, y);
        if (y > 0 && ++scrolls === 2) requestAnimationFrame(() => {
          late.style.height = 'auto';
          late.innerHTML = Array.from({ length: 40 }, (_, i) => '<a href="#' + i + '">Row ' + i + '</a>').join('');
        });
      };
    </script></body></html>`, { waitUntil: 'domcontentloaded' });
    const late = await page.evaluate(probe, { touchFloor: TOUCH_FLOOR, fieldFloor: FIELD_FLOOR });
    check(`late rows ${name}: judged at the real end of the page`,
      late.atBottom.reachedEnd === true && (late.atBottom.hidden.length > 0) === covered, late.atBottom);
  }
  // Controls inside a closed section have boxes but cannot be seen or tapped.
  // Open the same section and the crowding is real again.
  for (const open of [false, true]) {
    await page.goto('about:blank');
    await page.setContent(`<!doctype html><html><head><style>body { margin: 0; font: 12px/14px sans-serif; } a { display: block; width: 50px; height: 14px; }</style></head>
      <body><main><details ${open ? 'open' : ''} style="height:60px"><summary style="height:44px">More</summary><a id="folded" href="#a">Folded</a></details>
      <a id="plain" href="#b">Plain</a></main></body></html>`, { waitUntil: 'domcontentloaded' });
    const folded = await page.evaluate(probe, { touchFloor: TOUCH_FLOOR, fieldFloor: FIELD_FLOOR });
    check(`a small link beside ${open ? 'an open' : 'a closed'} section is ${open ? '' : 'not '}crowded by what is inside`,
      folded.targetsBelowWcag.some((target) => target.includes('#plain')) === open, folded.targetsBelowWcag);
  }
  // Rotation: the browser may scroll to keep the line in place, and a page that
  // throws the reader elsewhere must still be caught.
  for (const [name, turn, lost] of [
    ['content arriving above the reader', "early.style.height = '700px'; scrollTo(0, 1300);", false],
    ['a page that returns to its top', 'scrollTo(0, 0);', true],
    ['a line pushed away at the same offset', "early.style.height = '700px'; scrollTo(0, 600);", true],
  ]) {
    await page.goto('about:blank');
    await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
      html { overflow-anchor: none; } body { margin: 0; } p { height: 40px; margin: 0; }
    </style></head><body><main><div id="early"></div>${Array.from({ length: 80 }, (_, i) => `<p>Line ${i}</p>`).join('')}</main><script>
      let turns = 0;
      addEventListener('resize', () => { if (++turns === 2) { ${turn} } });
    </script></body></html>`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.scrollTo(0, 600));
    const size = page.viewportSize();
    const turned = await rotateAndBack(page, size);
    check(`rotation, ${name}: ${lost ? 'reading place lost' : 'reading place kept'}`,
      (turned.moved > Math.max(200, size.height * 0.5)) === lost, turned);
  }
  const thrown = (message, at) => Object.assign(new Error(message), { stack: `Error: ${message}\n    at ${at} (wkPage.js:376:25)` });
  check('the WebKit driver assertion is a lost browser', isWebKitDriverCrash(thrown('Assertion error', 'WKPage._onTargetCreated')), null);
  check('no other error is taken for a lost browser',
    ![thrown('Assertion error', 'WKPage._onTargetDestroyed'), thrown('boom', 'WKPage._onTargetCreated'), new Error('Assertion error'), undefined].some(isWebKitDriverCrash), null);
  return { passed: checks.every(item => item.passed), checks, scrollers: result.scrollers, targetsBelowPlatform: result.targetsBelowPlatform, targetsBelowWcag: result.targetsBelowWcag };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const browser = await chromium.launch(mobileBrowserLaunchOptions(chromium));
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const result = await runMobileProbeRegressions(page);
    console.log(JSON.stringify(result, null, 2));
    if (!result.passed) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
