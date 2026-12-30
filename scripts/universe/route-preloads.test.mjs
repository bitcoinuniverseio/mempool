import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { chunkFiles, readRouteMap, routeScore, scriptsFor, withPreloads } from './route-preloads.mjs';

const H = n => String(n).padStart(16, 'a');
const RUNTIME = `c.u=e=>(76===e?"common":e)+"."+{${[1, 2, 3, 4, 5, 6, 76].map(n => `${n}:"${H(n)}"`).join(',')}}[e]+".js"`;

function build() {
  const dir = mkdtempSync(join(tmpdir(), 'route-preloads-'));
  const put = (name, text) => writeFileSync(join(dir, name), text);
  put('runtime.0123456789abcdef.js', RUNTIME);
  put('main.0123456789abcdef.js', 'x=[{path:"",pathMatch:"full",loadChildren:()=>Promise.all([c.e(1),c.e(76)]).then(c.bind(c,9)).then(K=>K.BitcoinGraphsModule),data:{}},'
    + '{path:"",loadChildren:()=>Promise.all([c.e(3),c.e(76)]).then(c.bind(c,8)).then(K=>K.MasterPageModule)}]');
  put(`1.${H(1)}.js`, 'r=[{path:"",component:a,loadChildren:()=>c.e(2).then(c.bind(c,7)).then(t=>t.GraphsModule)}]');
  put(`2.${H(2)}.js`, 'r=[{path:"mining",component:m}];o={echarts:()=>c.e(5).then(c.bind(c,5)).then(t=>t.fittedEcharts)}');
  put(`3.${H(3)}.js`, 'r=[{path:"plain",component:q},{path:"tokens",loadComponent:()=>t.e(4).then(t.bind(t,4)).then(o=>o.TokensPage)},'
    + '{path:"rune/:id",loadComponent:()=>t.e(5).then(t.bind(t,5)).then(o=>o.RunePage)},{path:"gone",loadComponent:()=>t.e(6).then(t.bind(t,6)).then(o=>o.Gone)}]');
  put(`4.${H(4)}.js`, ''); put(`5.${H(5)}.js`, ''); put(`common.${H(76)}.js`, '');
  return dir;
}

test('chunk numbers become file names, named chunks included', () => {
  const files = chunkFiles(RUNTIME);
  assert.equal(files.get('1'), `1.${H(1)}.js`);
  assert.equal(files.get('76'), `common.${H(76)}.js`);
});

test('each page lists its own scripts, and only ones the build carries', async () => {
  const dir = build();
  try {
    const map = await readRouteMap(dir);
    assert.deepEqual(scriptsFor(map, '/'), [`1.${H(1)}.js`, `common.${H(76)}.js`, `2.${H(2)}.js`]);
    assert.deepEqual(scriptsFor(map, '/tokens'), [`3.${H(3)}.js`, `common.${H(76)}.js`, `4.${H(4)}.js`]);
    assert.deepEqual(scriptsFor(map, '/rune/840000:3').at(-1), `5.${H(5)}.js`);
    assert.ok(!scriptsFor(map, '/gone').some(name => name.startsWith('6.')));
    // A chart page asks for the charting library as well. The home page has no chart.
    assert.deepEqual(scriptsFor(map, '/mining'), [...scriptsFor(map, '/'), `5.${H(5)}.js`]);
    assert.deepEqual(scriptsFor(map, '/unknown/page'), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a folder that is not a build gives no map, and the document is untouched', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'route-preloads-'));
  try {
    assert.equal(await readRouteMap(dir), null);
    assert.equal(withPreloads('<head></head>', null, '/'), '<head></head>');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('only the home page asks for home data', () => {
  const map = { home: ['1.js'], pages: [{ path: 'tokens', files: ['3.js', '4.js'] }] };
  assert.match(withPreloads('<head></head>', map, '/'), /modulepreload" href="1\.js".*as="fetch".*<\/head>/);
  assert.doesNotMatch(withPreloads('<head></head>', map, '/tokens'), /as="fetch"/);
});

test('exact words beat parameters', () => {
  assert.ok(routeScore('tx/push', ['tx', 'push']) > routeScore('tx/:id', ['tx', 'push']));
  assert.equal(routeScore(':any', ['tx']), -1);
});
