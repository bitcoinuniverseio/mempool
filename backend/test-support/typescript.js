// What `import ts from 'typescript'` means in the unit tests (see jest.config.ts).
//
// Jest loads every package again for every test file, and the compiler is nine
// megabytes of source. Suites that run one product file by itself only ask it to
// translate text into text, so one copy, loaded by Node itself, serves all test
// files of a worker. A text that was translated before is not translated again.
const { createRequire } = process.getBuiltinModule('module');
const once = Symbol.for('universe.test.typescript');
const ts = createRequire(__filename)('typescript');

if (!ts[once]) {
  const done = new Map();
  ts[once] = { ...ts, transpileModule: (source, options) => {
    const key = JSON.stringify([source, options]);
    if (!done.has(key)) { done.set(key, ts.transpileModule(source, options)); }
    return { ...done.get(key) };
  } };
}

module.exports = ts[once];
