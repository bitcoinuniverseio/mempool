import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { installFixtures, ROUTES } from './capture.mjs';
import { gotoRead } from './open-page.mjs';
import { mobileProbe, TOUCH_FLOOR, FIELD_FLOOR } from './mobile-check.mjs';

// A new controlled CI browser only. Never attach to a user/browser session.
assert.ok(!process.env.CDP_URL && !process.env.BROWSER_CDP_URL);
const base = new URL(process.env.UNIVERSE_GATEWAY_BASE);
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.username + base.password + base.search + base.hash, '');
const route = ROUTES.find(r => r.id === 'address');
const engine=process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
assert.ok(['chromium','firefox'].includes(engine));

// The Portfolio button in the address header.
const LINK='app-address a.address-hero-cta[href^="/portfolio/bitcoin/"]';

/**
 * Opens the page, and gives one second attempt in a new context, as the mobile
 * check does for any page. Two CI runs stalled here for the full 90 s, while
 * the live page opened in under 5 s on an equally busy host, so the first stall
 * says what it was waiting for. A page that stalls twice fails.
 *
 * It waits for the link it measures, not for "load": Firefox once fetched all 65
 * files, had nothing left to wait for, and still never reported the page loaded.
 */
export async function openAddress(browser, options, { url = new URL(route.path, base).href, timeout = 90000, prepare = (context) => installFixtures(context, 'populated'), ready = LINK } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const context = await browser.newContext(options);
    const waiting = new Set();
    let finished = 0;
    try {
      await prepare(context);
      const page = await context.newPage();
      page.on('request', (request) => waiting.add(request));
      for (const event of ['requestfinished', 'requestfailed']) page.on(event, (request) => { waiting.delete(request); finished += 1; });
      await gotoRead(page, url, timeout);
      await page.locator(ready).waitFor({ state: 'visible', timeout });
      return { context, page };
    } catch (error) {
      await context.close().catch(() => undefined);
      if (error?.name !== 'TimeoutError') throw error;
      console.log(`stalled at ${options.viewport.width}x${options.viewport.height}, attempt ${attempt}: ${finished} requests done, ${waiting.size} waiting: ${[...waiting].slice(0, 10).map((request) => new URL(request.url()).pathname).join(', ') || 'none'}`);
      if (attempt === 2) throw error;
    }
  }
}

// Six viewports take 33 s in Firefox on an idle slot. On a full build host one
// page load alone passed 30 s, so the budget is for the machine, not the page.
test('shipped address portfolio link keeps a touch target at each failed CI viewport', { timeout: 600000 }, async () => {
  const browser = await ({chromium,firefox})[engine].launch({ headless: true });
  const reproducedCrowdedTargets=[];
  try {
    for (const [width, height] of [[320,640],[360,740],[390,844],[430,932],[844,390],[768,1024]]) {
      const { context, page } = await openAddress(browser, { viewport: {width,height}, ...(engine==='chromium'?{hasTouch:true,isMobile:true}:{}), serviceWorkers:'block' });
      try {
        const help=page.locator(LINK);
        await help.waitFor({state:'visible',timeout:10000});
        assert.ok((await help.getAttribute('href')).startsWith('/portfolio/bitcoin/mainnet/'));
        const rect=await help.boundingBox();
        // Firefox reports 44px as 43.99997 once the page is scaled.
        assert.ok(Math.round(rect.height*100)/100>=44, `${width}x${height} hit target height ${rect.height}`);
        let measured=await page.evaluate(mobileProbe,{touchFloor:TOUCH_FLOOR,fieldFloor:FIELD_FLOOR});
        assert.ok(!measured.targetsBelowWcag.some(x=>x.startsWith('app-address a')), `${width}: ${measured.targetsBelowWcag}`);
        // Restore the exact old inline geometry in this disposable page. The
        // unchanged production gate must detect the original crowded target.
        await page.addStyleTag({content:`.address-hero-actions{display:block!important} ${LINK}{display:inline!important;min-height:0!important;padding-block:0!important;border:0!important;font-size:14px!important}`});
        const failedPortraitWidths=engine==='firefox'?[320,360,390,430]:[360,390,430];
        // Chromium's Linux font wraps this text at320, so the old bounding
        // box is taller there. Assert the exact sizes that actually failed
        // for this engine, while keeping all six positive target checks.
        if(failedPortraitWidths.includes(width)) assert.ok((await help.boundingBox()).height<24, `${width}: old inline geometry remains under the minimum`);
        // The page around the link changed since the original failure, so no
        // neighbour sits inside its 24px circle any more. Place one small
        // target just under the link's centre so the negative control proves
        // the gate still flags an undersized, crowded link in any layout.
        await page.evaluate((link)=>{const r=document.querySelector(link).getBoundingClientRect();const n=document.createElement('a');n.href='#crowding-control';n.textContent='x';n.style.cssText=`position:fixed;left:${r.left+r.width/2-8}px;top:${r.top+r.height/2+6}px;width:16px;height:10px;font-size:8px;line-height:10px;z-index:2147483647`;document.body.appendChild(n);},LINK);
        measured=await page.evaluate(mobileProbe,{touchFloor:TOUCH_FLOOR,fieldFloor:FIELD_FLOOR});
        if(measured.targetsBelowWcag.some(x=>x.startsWith('app-address a'))) reproducedCrowdedTargets.push(width);
      } finally { await context.close(); }
    }
    for(const width of engine==='firefox'?[320,360,390,430]:[360,390,430]) assert.ok(reproducedCrowdedTargets.includes(width), `${engine}: old crowded geometry must fail at ${width}`);
  } finally { await browser.close(); }
});
