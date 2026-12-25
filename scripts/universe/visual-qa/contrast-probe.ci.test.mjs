import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { contrastProbe } from './contrast-probe.mjs';

// Text painted with a gradient shows that gradient as its ink. Reading it as
// the background reported a readable title as white on white on every run,
// which is how a real white on white title would go unnoticed.
let browser;
let page;
before(async () => {
  browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  page = await browser.newPage();
});
after(() => browser?.close());

const failing = async (body) => {
  await page.setContent(`<!doctype html><style>body{margin:0;background:#fff}div{padding:20px}h1{font:700 40px sans-serif;margin:0}
    .clip{color:#fff;-webkit-text-fill-color:transparent;-webkit-background-clip:text;background-clip:text}</style>${body}`);
  return (await page.evaluate(contrastProbe)).text.map((row) => `${row.text} ${row.ratio}`);
};
const white = 'linear-gradient(100deg, #fff 30%, #f5c27a 70%, #f7931a)';

test('a light gradient title on a dark stage is readable', async () => {
  assert.deepEqual(await failing(`<div style="background:linear-gradient(#120a1c,#0b0712)"><h1 class="clip" style="background-image:${white}">Title</h1></div>`), []);
});
test('the same title on white is still white on white', async () => {
  assert.deepEqual(await failing(`<div><h1 class="clip" style="background-image:${white}">Title</h1></div>`), ['Title 1']);
});
test('one unreadable stop is enough to fail', async () => {
  assert.equal((await failing(`<div style="background:#0b0712"><h1 class="clip" style="background-image:linear-gradient(#fff, #120a1c)">Title</h1></div>`)).length, 1);
});
test('a word inside a gradient title is measured with that gradient', async () => {
  assert.deepEqual(await failing(`<div style="background:#0b0712"><h1 class="clip" style="background-image:${white}">A <span>word</span></h1></div>`), []);
  assert.equal((await failing(`<div><h1 class="clip" style="background-image:${white}">A <span>word</span></h1></div>`)).length, 2);
});
test('see-through text with nothing clipped to it is invisible', async () => {
  assert.deepEqual(await failing(`<div><h1 style="color:#000;-webkit-text-fill-color:transparent">Title</h1></div>`), ['Title 1']);
});
test('plain white on white, and white on a white gradient, still fail', async () => {
  assert.deepEqual(await failing('<div><h1 style="color:#fff">Title</h1></div>'), ['Title 1']);
  assert.deepEqual(await failing(`<div style="background:${white}"><h1 style="color:#fff">Title</h1></div>`), ['Title 1']);
});
