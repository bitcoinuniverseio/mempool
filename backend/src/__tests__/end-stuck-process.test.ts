import { execFileSync, spawn } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import * as ts from 'typescript';

// Opening a pipe that nobody writes to holds a file worker in the kernel, as a slow disk sync does.
describe('a process with a file worker held in the kernel', () => {
  let directory: string;
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'end-stuck-')); execFileSync('mkfifo', [join(directory, 'pipe')]); });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  async function run(end: string): Promise<{ signal: string | null; ended: boolean }> {
    const child = spawn(process.execPath, ['-e', `require('fs').open('pipe', 'r', () => undefined); setTimeout(() => { ${end} }, 200);`], { cwd: directory, stdio: 'ignore' });
    let ended = true;
    const limit = setTimeout(() => { ended = false; child.kill('SIGKILL'); }, 4000);
    const signal = await new Promise<string | null>(done => child.on('exit', (_code, by) => done(by)));
    clearTimeout(limit);
    return { signal, ended };
  }

  it('does not leave through process.exit, but does through endStuckProcess', async () => {
    const source = readFileSync(resolve(__dirname, '../api/end-stuck-process.ts'), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const [exit, killed] = await Promise.all([run('process.exit(70)'), run(`const exports = {}; ${code}; exports.endStuckProcess();`)]);
    expect(exit.ended).toBe(false);
    expect(killed).toEqual({ signal: 'SIGKILL', ended: true });
  });
});
