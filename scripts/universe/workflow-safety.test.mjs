import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const workflow = name => readFileSync(new URL(`../../.github/workflows/${name}.yml`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const payload = 'literal-$(printf INJECTED)-`printf INJECTED`-"; printf INJECTED; #';

test('all browser jobs consume one sealed frontend instead of rebuilding on cache misses', () => {
  const source = workflow('universe-ci');
  const browserJobs = source.slice(source.indexOf('\n  routes:\n'));
  // The route slices, the visual matrix, the mobile job and the other engines.
  assert.notEqual(source.indexOf('\n  routes:\n'), -1);
  assert.doesNotMatch(browserJobs, /npm run build:universe|actions\/cache\/restore/);
  // The build travels through the runner host's local store, not Actions
  // artifact storage, whose free-plan quota is full.
  assert.doesNotMatch(source, /actions\/(upload|download)-artifact@[^\n]*\n\s+with:\n\s+name: universe-frontend-/);
  const store = /STORE: \/opt\/actions-runner\/_local-artifacts\/\$\{\{ github\.repository \}\}\/\$\{\{ github\.run_id \}\}\/universe-frontend-\$\{\{ github\.sha \}\}/g;
  assert.equal((source.match(store) || []).length, 5);
  assert.equal((browserJobs.match(store) || []).length, 4);
  assert.equal((browserJobs.match(/frontend-ci-artifact\.mjs verify/g) || []).length, 4);
  assert.equal((source.match(/frontend-ci-artifact\.mjs seal/g) || []).length, 1);
  assert.match(source.slice(source.indexOf('  mobile-engines:')), /- \/opt\/actions-runner\/_local-artifacts:\/opt\/actions-runner\/_local-artifacts/);
  const engines = source.slice(source.indexOf('  mobile-engines:'));
  // Three WebKit parts at once. The step waits for each part and keeps its result.
  assert.match(engines, /--browser=webkit[^\n]*--shard=\$shard\/3 \\\n[^\n]*2>&1 &\n\s+pids="\$pids \$!"/);
  assert.match(engines, /for pid in \$pids; do wait "\$pid" \|\| status=1; done/);
  assert.match(engines, /A third engine[^\n]*\n\s+if: \$\{\{ !cancelled\(\) \}\}/);
  // Firefox the same way, in four parts.
  const third = engines.split(/\n      - name: /).find(step => step.startsWith('A third engine'));
  assert.equal((third.match(/2>&1 &\n\s+pids="/g) || []).length, 2);
  assert.match(third, /for part in late-collections clear-focus late-chain-home; do\n[^\n]*node --test \$part\.ci\.test\.mjs > /);
  assert.match(third, /for pid in \$pids; do wait "\$pid" \|\| status=1; done/);
  assert.match(third, /exit \$status\s*$/);
});

test('the lint and the unit tests run beside the build and both must pass before it is kept', () => {
  const source = workflow('universe-ci');
  const job = source.slice(source.indexOf('\n  frontend-build:\n'), source.indexOf('\n  routes:\n'));
  const at = text => { assert.equal(job.split(text).length, 2, text); return job.indexOf(text); };
  const start = at('beside.sh start "$RUNNER_TEMP/beside" "lint=npm run lint" "unit-tests=npm run test:ci"');
  const build = at('run: npm run build:universe');
  const kept = at('frontend-ci-artifact.mjs seal');
  assert.ok(start < build);
  for (const [name, key] of [['Lint', 'lint'], ['Unit tests', 'unit-tests']]) {
    const verdict = at(`- name: ${name}\n        if: \${{ !cancelled() && steps.beside.outcome == 'success' }}\n        run: bash scripts/universe/beside.sh result "$RUNNER_TEMP/beside" ${key}\n`);
    assert.ok(build < verdict && verdict < kept, name);
  }
  assert.doesNotMatch(job, /continue-on-error/);
});

test('focused Firefox regression shares the established container launch environment', () => {
  const source = workflow('universe-ci');
  const validate = text => {
    const steps = text.split(/\n      - name:/);
    const focused = steps.filter(step => step.includes('UNIVERSE_BROWSER_ENGINE=firefox node --test address-portfolio-target.ci.test.mjs'));
    assert.equal(focused.length, 1);
    assert.match(focused[0], /env:\s*\n(?:\s*#[^\n]*\n)*\s*HOME: \/root\s*\n/);
    assert.match(focused[0], /--browser=firefox --routes=home,tx,address,blocks,docs/);
    assert.ok(focused[0].indexOf('node --test address-portfolio-target') < focused[0].indexOf('node mobile-check.mjs'));
  };
  validate(source);
  // Reproduce the actual failing job: a separate regression step launched
  // Firefox as root with the container's pwuser-owned inherited home.
  const misplaced = source.replace('            UNIVERSE_GATEWAY_BASE=http://127.0.0.1:$GATEWAY_PORT UNIVERSE_BROWSER_ENGINE=firefox node --test address-portfolio-target.ci.test.mjs', '      - name: Misplaced regression\n        run: UNIVERSE_GATEWAY_BASE=http://127.0.0.1:$GATEWAY_PORT UNIVERSE_BROWSER_ENGINE=firefox node --test address-portfolio-target.ci.test.mjs');
  assert.throws(() => validate(misplaced));
});

test('the longest browser job starts with the build and waits for nothing else', () => {
  const source = workflow('universe-ci');
  const job = name => source.slice(source.indexOf(`\n  ${name}:\n`)).slice(1).split(/\n  [a-z][a-z-]*:\n/)[0];
  const engines = job('mobile-engines');
  assert.match(engines, /^    needs: frontend-build$/m);
  // It is skipped only when the build failed, and then the required check
  // "Frontend build" is red, or when the change cannot reach a page.
  assert.deepEqual(engines.match(/^    if:.*$/gm), ["    if: needs.frontend-build.outputs.pages != 'unchanged'"]);
  assert.match(job('frontend'), /^    needs: \[frontend-build, routes\]$/m);
  assert.match(job('frontend'), /^    if: always\(\)$/m);
});

test('browser jobs are left out only for a pull request into develop that cannot change a page', () => {
  const source = workflow('universe-ci');
  const job = name => source.slice(source.indexOf(`\n  ${name}:\n`)).slice(1).split(/\n  [a-z][a-z-]*:\n/)[0];
  const script = (text, name) => text.split(`- name: ${name}\n`)[1].match(/ run: \|\n((?: {10}[^\n]*\n|\n)+)/)[1].replace(/^ {10}/gm, '');
  for (const name of ['routes', 'visual', 'mobile', 'mobile-engines']) {
    assert.match(job(name), /^    needs: (frontend-build|\[frontend-build, frontend\])$/m, name);
    assert.deepEqual(job(name).match(/^    if:.*$/gm), ["    if: needs.frontend-build.outputs.pages != 'unchanged'"], name);
  }
  for (const name of ['docs', 'backend', 'frontend-build']) assert.doesNotMatch(job(name), /^    if:/m, name);
  assert.match(job('frontend-build'), /fetch-depth: 2\n/);

  const scope = script(job('frontend-build'), 'Can this pull request change a page');
  const directory = mkdtempSync(join(tmpdir(), 'page-scope-'));
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: directory, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const put = (path, text) => { mkdirSync(join(directory, path, '..'), { recursive: true }); writeFileSync(join(directory, path), text); };
  const decide = (event = 'pull_request', target = 'develop') => {
    const output = join(directory, '.git', 'step-output');
    writeFileSync(output, '');
    const result = spawnSync('bash', ['-c', scope], { cwd: directory, encoding: 'utf8', env: { ...process.env, EVENT: event, TARGET: target, GITHUB_OUTPUT: output } });
    assert.equal(result.status, 0, result.stderr);
    return readFileSync(output, 'utf8').trim();
  };
  try {
    git('init', '-q', '-b', 'develop');
    put('backend/a.ts', 'a long enough line to be seen as the same file\n'); put('frontend/b.ts', 'another long enough line to be seen as the same file\n'); put('frontend/c.ts', 'stays\n');
    git('add', '.'); git('commit', '-qm', 'base');
    // What a pull request run checks out: the change merged into its base,
    // which has moved on with a page change of its own.
    const merged = change => {
      git('checkout', '-q', 'develop'); git('checkout', '-q', '-B', 'change'); change();
      git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', 'change');
      git('checkout', '-q', '-B', 'base', 'develop'); put('frontend/other.ts', 'x'); git('add', '-A'); git('commit', '-qm', 'base moves');
      git('merge', '-q', '--no-ff', '-m', 'merge', 'change');
    };
    merged(() => { put('backend/a.ts', 'new\n'); put('rust/x.rs', 'x'); put('docs/y.md', 'y'); });
    assert.equal(decide(), 'pages=unchanged');
    assert.equal(decide('pull_request', 'main'), 'pages=check');
    assert.equal(decide('push', ''), 'pages=check');
    assert.equal(decide('workflow_dispatch', ''), 'pages=check');
    for (const path of ['frontend/b.ts', 'scripts/universe/x.mjs', '.github/workflows/universe-ci.yml', 'README.md', 'frontend/src/app/docs/x.ts', 'backend-tools/x', 'backend/\u00e9.ts']) {
      merged(() => { put('backend/a.ts', 'new\n'); put(path, 'new\n'); });
      assert.equal(decide(), 'pages=check', path);
    }
    merged(() => git('mv', 'frontend/b.ts', 'backend/b.ts'));
    assert.equal(decide(), 'pages=check', 'a file moved out of the frontend');
    merged(() => {});
    assert.equal(decide(), 'pages=check', 'no changed file');
    git('checkout', '-q', 'change');
    assert.equal(decide(), 'pages=check', 'not a merge commit');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }

  // The required check says what really happened, never more.
  const verdict = script(job('frontend'), 'The build and every route passed');
  for (const [BUILD, ROUTES, PAGES, passes] of [
    ['success', 'success', 'check', true], ['success', 'skipped', 'unchanged', true],
    ['success', 'skipped', 'check', false], ['success', 'skipped', '', false],
    ['success', 'failure', 'check', false], ['success', 'cancelled', 'check', false],
    ['failure', 'skipped', 'unchanged', false], ['failure', 'skipped', '', false],
    ['success', 'failure', 'unchanged', false],
  ]) {
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', verdict], { encoding: 'utf8', env: { ...process.env, BUILD, ROUTES, PAGES } });
    assert.equal(result.status === 0, passes, `${BUILD} ${ROUTES} ${PAGES}`);
  }
});

test('smoke origin remains one literal argument in every actual smoke command', () => {
  const source = workflow('universe-production-smoke');
  const commands = source.split('\n').filter(line => /run: node .*\$SMOKE_ORIGIN/.test(line)).map(line => line.trim().slice(5));
  for (const match of source.matchAll(/run: >-\n\s+(node [^\n]+)\n\s+(--origin=[^\n]+)/g)) {
    commands.push(`${match[1]} ${match[2]}`);
  }
  assert.equal(commands.length, 4);
  for (const command of commands) {
    assert.doesNotMatch(command, /\$\{\{/);
    const result = spawnSync('bash', ['-c', `node() { printf '%s\\0' "$@"; }; ${command}`], {
      encoding: 'utf8', env: { ...process.env, SMOKE_ORIGIN: payload }, timeout: 10_000,
    });
    assert.equal(result.status, 0, result.stderr);
    const args = result.stdout.split('\0').filter(Boolean);
    assert.ok(args.includes(payload) || args.includes(`--origin=${payload}`), JSON.stringify(args));
    assert.ok(args.length <= 3, JSON.stringify(args));
  }
});

test('parameterized workflow only checks out the dispatched ref with read permission', () => {
  const source = workflow('e2e_parameterized');
  assert.doesNotMatch(source, /REF_INPUT|refs\/pull|determine-ref|github\.event\.inputs\.ref/);
  assert.match(source, /permissions:\n  contents: read/);
  assert.equal((source.match(/persist-credentials: false/g) ?? []).length, 2);
});

test('database wait fails when every authenticated read fails', () => {
  const source = workflow('backend-integration');
  const block = source.match(/- name: Wait for an authenticated database query[\s\S]*?run: \|\n([\s\S]*?)(?=\n      - name:)/)?.[1];
  assert.ok(block);
  for (const [answer, success] of [['1', true], ['', false], ['0', false]]) {
    const result = spawnSync('bash', ['-c', 'docker() { printf "%s" "$DB_ANSWER"; }; timeout() { shift; "$@"; }; sleep() { :; };\n'+block], {
      encoding: 'utf8', env: { ...process.env, DB_ANSWER: answer }, timeout: 10_000,
    });
    assert.equal(result.status === 0, success, result.stdout + result.stderr);
  }
});

test('shared runner Rust remains provisioned and Docker tests reserve their own resources', () => {
  assert.doesNotMatch(workflow('universe-ci'), /rustup toolchain uninstall|rustup default|sh \/tmp\/rustup/);
  const source = workflow('docker');
  assert.match(source, /COMPOSE_PROJECT_NAME: mempool-images-/);
  assert.match(source, /127\.0\.0\.1::8080/);
  assert.doesNotMatch(source, /\/tmp\/modify_compose\.py/);
});

test('actual Docker compose preparation assigns database tmpfs to the database and reserves a private port', () => {
  const source = workflow('docker');
  const python = source.match(/<< 'SCRIPT_END'\n([\s\S]*?)          SCRIPT_END/)?.[1].replace(/^          /gm, '');
  assert.ok(python);
  const directory = mkdtempSync(join(tmpdir(), 'compose-test-'));
  try {
    mkdirSync(join(directory, 'docker'));
    writeFileSync(join(directory, 'docker', 'docker-compose.yml'), readFileSync(new URL('../../docker/docker-compose.yml', import.meta.url)));
    const result = spawnSync(process.env.PYTHON_FOR_RELEASE_TESTS || 'python3', ['-c', python], {
      cwd: directory, encoding: 'utf8', env: { ...process.env, TAG: 'local-check' }, timeout: 10_000,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    const generated = readFileSync(join(directory, 'docker-compose.test.yml'), 'utf8').replaceAll('\r\n', '\n');
    const web = generated.split('  web:\n')[1].split('  api:\n')[0];
    const db = generated.split('  db:\n')[1].split('  nats:\n')[0];
    assert.match(web, /127\.0\.0\.1::8080/);
    assert.doesNotMatch(web, /tmpfs:/);
    assert.match(db, /tmpfs:\n      - \/var\/lib\/mysql/);
    assert.doesNotMatch(db, /\.\/mysql\/data/);
    assert.match(generated, /image: test-backend:local-check/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('container gate: develop and main pull requests touching the templates build without publishing', () => {
  const source = workflow('docker');
  const [before, after] = source.split('\njobs:\n');
  // Triggers: pull requests to the fork's integration branches, scoped to the
  // container templates and the runtime configuration they render, plus an
  // explicit dispatch. No tag push, no upstream master, no label shortcut.
  assert.match(before, /pull_request:\n    branches: \[develop, main\]/);
  assert.doesNotMatch(before, /^\s+push:\n\s+tags:/m);
  assert.doesNotMatch(source, /master|docker-push|labeled/);
  for (const path of ["'docker/**'", "'backend/mempool-config.sample.json'", "'frontend/mempool-frontend-config.sample.json'", "'production/mempool-config.*.json'", "'rust/gbt/rust-toolchain'"]) {
    assert.ok(before.includes(`      - ${path}`), path);
  }
  assert.match(before, /workflow_dispatch:\n    inputs:\n      tag:/);
  assert.match(before, /publish:\n[\s\S]*?type: boolean\n\s+default: false/);
  // The gate job builds locally and never pushes; only the dispatched
  // publication job does, and only when asked.
  const gate = after.split('\n  build:\n')[0];
  const publish = after.split('\n  build:\n')[1].split('\n  tag-latest:\n')[0];
  const latest = after.split('\n  tag-latest:\n')[1];
  assert.match(gate, /--load/);
  assert.doesNotMatch(gate, /push=true|login-action|DOCKER_PASSWORD/);
  assert.match(publish, /if: \|\n\s+needs\.test-images\.result == 'success' &&\n\s+github\.event_name == 'workflow_dispatch' &&\n\s+github\.event\.inputs\.publish == 'true'/);
  assert.match(latest, /github\.event\.inputs\.publish == 'true' && github\.event\.inputs\.latest == 'true'/);
  assert.doesNotMatch(source, /github\.ref_name|GITHUB_REF\//);
  // Container jobs run on the self-hosted fleet, including pull requests; the
  // fleet job-started hook refuses fork code before checkout.
  const runnerLines = source.split('\n').filter(line => line.trim().startsWith('runs-on:'));
  assert.equal(runnerLines.length, 3);
  assert.deepEqual(runnerLines, Array(3).fill('    runs-on: [self-hosted, Linux, X64, universe]'));
  // The dispatched tag is validated before it reaches a shell or a registry.
  for (const block of [gate, publish, latest]) {
    assert.match(block, /case "\$DISPATCH_TAG" in\n\s+''\|\*\[!A-Za-z0-9\._-\]\*\)/);
  }
});

test('Docker build cannot mutate global swap or restart the shared daemon', () => {
  const source = workflow('docker');
  assert.doesNotMatch(source, /sudo\s+(?:swapoff|swapon|mkswap|mount)|sudo\s+systemctl\s+restart\s+docker|\/mnt\/swapfile/);
  assert.match(source, /docker buildx build/);
  assert.match(source, /type=registry,push=true/);
});

test('closing a pull request stops its own CI run and never the run of a branch', () => {
  const group = source => /^concurrency:\n(?:  #[^\n]*\n)*  group: (.+)$/m.exec(source)?.[1];
  const number = '${{ github.event.pull_request.number }}';
  assert.equal(group(workflow('universe-ci')), 'universe-ci-${{ github.ref }}');
  // `github.ref` of a pull request run is refs/pull/N/merge.
  assert.equal(group(workflow('ci-closed-pull-request')), `universe-ci-refs/pull/${number}/merge`);
  assert.match(workflow('ci-closed-pull-request'), /types: \[closed\]/);
});

test('every job line keeps its waiting jobs and has a name older workflow copies do not use', () => {
  const jobs = workflow('universe-ci').split('\njobs:\n')[1];
  const lines = [...jobs.matchAll(/^    concurrency:\n      group: (.+)\n      cancel-in-progress: false\n(.*)$/gm)];
  assert.equal(lines.length, 6);
  for (const [, name, queue] of lines) {
    assert.match(name, /^universe-ci-line-/);
    assert.equal(queue, '      queue: max');
  }
});
