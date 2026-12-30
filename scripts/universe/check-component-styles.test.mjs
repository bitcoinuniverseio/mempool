import assert from 'node:assert/strict';
import test from 'node:test';
import { builtComponents, sourceComponents, strangers } from './check-component-styles.mjs';

const source = `
@Component({ selector: 'app-head', template: '<h1></h1>', styles: [\`.nav-link { gap: 2px; } h1:hover { margin: 0; }\`] }) class Head {}
@Component({ selector: 'app-list', styles: [\`.mark { width: 56px; } .tile img { margin: 0; }\`] }) class List {}
@Component({ selector: 'app-bare', template: '' }) class Bare {}`;
const own = (selector, styles) => `i.VBU({type:r,selectors:[["${selector}"]],decls:1,styles:[${styles}],changeDetection:0})`;
const head = '".nav-link[_ngcontent-%COMP%]{gap:2px}h1[_ngcontent-%COMP%]:hover{margin:0}"';
const list = '".mark[_ngcontent-%COMP%]{width:56px}.tile[_ngcontent-%COMP%]   img[_ngcontent-%COMP%]{margin:0}"';

test('reads the names of each component with inline styles', () => {
  assert.deepEqual(sourceComponents(source), [
    { selector: 'app-head', names: ['.nav-link'] }, { selector: 'app-list', names: ['.mark', '.tile'] },
  ]);
});

test('passes when each component has its own styles', () => {
  assert.deepEqual(strangers(sourceComponents(source), builtComponents(own('app-head', head) + own('app-list', list))), { compared: 2, wrong: [] });
});

test('names the component that got the styles of its neighbour', () => {
  const { wrong } = strangers(sourceComponents(source), builtComponents(own('app-head', list) + own('app-list', list)));
  assert.deepEqual(wrong.map(({ selector }) => selector), ['app-head']);
});

test('names a component that lost its styles', () => {
  const { wrong } = strangers(sourceComponents(source), builtComponents(`i.VBU({type:r,selectors:[["app-head"]],decls:1})` + own('app-list', list)));
  assert.deepEqual(wrong.map(({ selector }) => selector), ['app-head']);
});

test('follows a style text that several components share', () => {
  assert.deepEqual(strangers(sourceComponents(source), builtComponents(`const $a=1,d=${list};` + own('app-head', head) + own('app-list', 'd'))).wrong, []);
});
