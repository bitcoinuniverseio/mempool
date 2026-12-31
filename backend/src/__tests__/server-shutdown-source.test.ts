import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as vm from 'vm';
import * as ts from 'typescript';
import { MempoolIndex } from '../api/mempool-index';
import { RbfBodyStore } from '../api/rbf-body-store';
import { TaskDrain } from '../api/task-drain';
import { gracefulShutdown, ShutdownProgress } from '../api/graceful-shutdown';
import * as http from 'http';
import { once } from 'events';
import WebSocket from 'ws';

/** Execute the actual entrypoint class without booting its production singleton. */
function sourceServer(mining: Promise<void>, database: Promise<void>) {
  const events: string[] = [];
  const errors: string[] = [];
  const backstop = { delayMs: 0, steps: [] as string[] };
  let shutdown: Promise<void> | undefined;
  const noop = () => undefined;
  const done = async () => undefined;
  const modules: Record<string, unknown> = {
    './config': { default: { MEMPOOL: { SPAWN_CLUSTER_PROCS: 0 }, LIGHTNING: { ENABLED: false }, REDIS: { ENABLED: false } } },
    './api/task-drain': { TaskDrain },
    './api/common': { Common: { isLiquid: () => false } },
    './api/shutdown-backstop': { startShutdownBackstop: (delayMs: number) => { backstop.delayMs = delayMs; return (step: string) => { backstop.steps.push(step); }; } },
    './api/end-stuck-process': { endStuckProcess: () => { events.push('killed'); } },
    './api/graceful-shutdown': { ShutdownProgress, gracefulShutdown: (...args: Parameters<typeof gracefulShutdown>) => { shutdown = gracefulShutdown(...args); return shutdown; } },
    './database': { default: { drain: () => database, close: async () => { events.push('database-closed'); } } },
    './indexer': { default: { stop: () => { events.push('indexer-stopped'); }, drain: () => mining } },
    './api/statistics/statistics': { default: { stop: noop, drain: done } },
    './tasks/pools-updater': { default: { stop: noop } },
    './api/blocks': { default: { drain: done } },
    './api/disk-cache': { default: { drain: done, $saveCacheToDisk: done } },
    './api/intelligence/templates/template-collector.service': { templateCollectorService: { stopPolling: noop, drain: done } },
    './api/backend-info': { default: { stopPolling: noop, getShortCommitHash: () => 'source-fixture' } },
    './api/capabilities': { default: { preflight: () => [] } },
    './api/admin-adapter/admin-adapter.runtime': { runtimeMetrics: { stop: noop } },
    './api/intelligence/private-submission/private-relay.runtime': { stopPrivateRelayWorker: noop, drainPrivateRelayWorker: done },
    './api/intelligence/identity/developer-identity': { developerIdentity: { stopOutboxWorker: noop, drainOutboxWorker: done } },
    './api/intelligence/bootstrap/bootstrap.service': { default: { stopWorker: noop, drainWorker: done } },
    './api/intelligence/time-machine/time-machine.service': { timeMachineService: { closeHistory: async () => { events.push('history-flushed'); } } },
    './api/intelligence/events/intelligence-event-bus': { eventBus: { drain: done } },
    './api/fractal/fractal.runtime': { closeFractalRuntime: done },
    './api/intelligence/quantum/pqsb-indexer': { pqsbSegwitService: { isEnabled: () => false, start: noop, stop: done } },
    './api/mempool-blocks': { default: { closeSelectionWorker: done } },
    './api/mempool': { default: { destroy: noop } },
    './api/rbf-cache': { default: { destroy: noop, closeBodies: done, stopRestore: jest.fn() } },
    './api/memory-cache': { default: { destroy: noop } },
    './api/bitcoin/bitcoin-api-factory': { default: { closeTransport: () => { events.push('transport-closed'); } } },
    './logger': { default: { debug: noop, notice: noop, warn: (message: string) => { events.push('warn: ' + message); }, err: (message: string) => { errors.push(message); } } },
  };
  const source = readFileSync(resolve(__dirname, '../index.ts'), 'utf8');
  const bootstrap = '((): Server => new Server())();';
  if (!source.endsWith(bootstrap + '\r\n') && !source.endsWith(bootstrap + '\n')) throw new Error('Source bootstrap contract changed');
  const isolated = source.replace(bootstrap, '') + '\n(globalThis as any).TestServer = Server;';
  const code = ts.transpileModule(isolated, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const processState = { exit: jest.fn(), on: jest.fn(), env: {}, exitCode: undefined as number | undefined, getActiveResourcesInfo: () => ['TCPSocketWrap', 'TCPSocketWrap', 'Timeout'] };
  const sandbox: any = { exports: {}, process: processState, setInterval, clearInterval, setTimeout, clearTimeout,
    require: (name: string) => {
      const module = modules[name] as Record<string, unknown> | undefined ?? {};
      module.__esModule = true;
      return module;
    } };
  vm.runInNewContext(code, sandbox);
  const server = Object.create(sandbox.TestServer.prototype);
  server.shuttingDown = false;
  server.work = new TaskDrain();
  server.timers = new Set();
  server.mainLoopWatchdog = { end: noop };
  return { server, events, errors, backstop, processState, modules, shutdown: () => shutdown };
}

function sandboxDeadline(server: any): number {
  return Object.getPrototypeOf(server).constructor.SHUTDOWN_DEADLINE_MS;
}

/** Load the actual maintenance constructors without connecting native clients. */
function maintenanceSingleton(file: string): any {
  const source = readFileSync(resolve(__dirname, '../api', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const sandbox: any = { exports: {}, setInterval, clearInterval,
    require: (name: string) => name === './rbf-body-store' ? { __esModule: true, RbfBodyStore }
      : name === './mempool-index' ? { __esModule: true, MempoolIndex }
      : ({ __esModule: true, default: name === '../config' ? { MEMPOOL: { NETWORK: 'mainnet' } } : {} }) };
  vm.runInNewContext(code, sandbox);
  return sandbox.exports.default;
}

describe('actual native signal shutdown source', () => {
  it('releases all actual maintenance intervals only after driver completion and preserves cached data', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    let completeDriver!: () => void;
    const driver = new Promise<void>(resolve => { completeDriver = resolve; });
    const { server, modules, events, processState } = sourceServer(Promise.resolve(), driver);
    const caches = ['mempool.ts', 'rbf-cache.ts', 'memory-cache.ts'].map(maintenanceSingleton);
    ['mempool', 'rbf-cache', 'memory-cache'].forEach((name, i) => { (modules['./api/' + name] as any).default = caches[i]; });
    caches[2].set('fixture', 'retained', 'value', 60);
    expect(jest.getTimerCount()).toBe(3);
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped']);
    expect(jest.getTimerCount()).toBe(5);
    completeDriver();
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(processState.exitCode).toBe(0);
    // Only the unref'd deadline and the grace for leftover handles remain; neither keeps the process alive.
    expect(jest.getTimerCount()).toBe(2);
    expect(caches[2].get('fixture', 'retained')).toBe('value');
    for (const cache of caches) cache.destroy();
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it.each(['uncaughtException', 'unhandledRejection'])('ends by signal on %s, because a normal exit waits for a stuck disk sync, and saves nothing', event => {
    const { server, events, processState } = sourceServer(Promise.resolve(), Promise.resolve());
    server.forceExit(event, 1);
    server.forceExit('SIGTERM');
    expect(events).toEqual(['killed']);
    expect(processState.exit).not.toHaveBeenCalled();
  });

  it('does not exit or close resources before controlled late mining and real driver completion', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    let completeMining!: () => void;
    let completeDriver!: () => void;
    const mining = new Promise<void>(resolve => { completeMining = resolve; });
    const driver = new Promise<void>(resolve => { completeDriver = resolve; });
    const { server, events, processState, modules } = sourceServer(mining, driver);
    server.forceExit('SIGTERM');
    // Reading the saved history can take many minutes; the shutdown must not wait for its end.
    expect((modules['./api/rbf-cache'] as any).default.stopRestore).toHaveBeenCalledTimes(1);
    server.forceExit('SIGTERM');
    jest.advanceTimersByTime(6000);
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped']);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBeUndefined();
    completeMining();
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped']);
    completeDriver();
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped', 'history-flushed', 'database-closed', 'transport-closed']);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(0);
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('holds an enabled independent owner instead of calling an incomplete drain success', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, processState, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./config'] as any).default.LIGHTNING.ENABLED = true;
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped']);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(1);
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('retains a diagnostic hold on actual pool close failure', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, processState, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./database'] as any).default.close = async () => { throw new Error('pool close failed'); };
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped', 'history-flushed']);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(1);
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('exits at the deadline and names the stuck owner when a drain never settles', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const never = new Promise<void>(() => undefined);
    const { server, events, errors, processState, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    const saveCache = jest.fn(async () => undefined);
    (modules['./api/disk-cache'] as any).default.$saveCacheToDisk = saveCache;
    (modules['./api/statistics/statistics'] as any).default.drain = () => never;
    server.forceExit('SIGTERM');
    jest.advanceTimersByTime(sandboxDeadline(server) - 1);
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(processState.exit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(events).toContain('killed');
    expect(errors).toEqual(['Graceful shutdown did not exit within 120 s; stuck in drainProducers (waiting on: statistics). Exiting.']);
    // Exiting at the deadline never ran a partial save or released resources after the stuck drain.
    expect(saveCache).not.toHaveBeenCalled();
    expect(events).not.toContain('database-closed');
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('exits at the deadline when a failed drain holds the process', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, errors, processState, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./database'] as any).default.close = async () => { throw new Error('pool close failed'); };
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(errors).toEqual([expect.stringContaining('Graceful shutdown held in releaseResources until the deadline:')]);
    jest.advanceTimersByTime(sandboxDeadline(server));
    expect(processState.exit).not.toHaveBeenCalled();
    expect(events).toContain('killed');
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('exits with the drained status soon after a complete shutdown when handles stay open, and names them', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, errors, processState } = sourceServer(Promise.resolve(), Promise.resolve());
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(processState.exitCode).toBe(0);
    const grace = Object.getPrototypeOf(server).constructor.LEFTOVER_HANDLES_GRACE_MS;
    expect(grace).toBeLessThanOrEqual(5000);
    jest.advanceTimersByTime(grace - 1);
    expect(processState.exit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(processState.exit).toHaveBeenCalledWith(0);
    expect(events).toContain('warn: Everything is saved, but handles are still open after 5 s: {"TCPSocketWrap":2,"Timeout":1}. Exiting.');
    expect(errors).toEqual([]);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('drains real HTTP and upgraded WebSocket connections without a shutdown phase deadlock', /** @asyncUnsafe Jest owns the test. */ async () => {
    const nativeHttp = http.createServer((_request, response) => {
      setTimeout(() => response.end('completed'), 15);
    });
    const nativeWs = new WebSocket.Server({ server: nativeHttp });
    await new Promise<void>(resolve => nativeHttp.listen(0, '127.0.0.1', resolve));
    const port = (nativeHttp.address() as { port: number }).port;
    const client = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(client, 'open');
    const response = new Promise<void>((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}`, result => {
        result.resume();
        result.on('end', resolve);
      }).on('error', reject);
    });
    const requestArrived = once(nativeHttp, 'request');
    await requestArrived;
    const wsClosed = once(client, 'close');
    const httpClosed = once(nativeHttp, 'close');
    const { server, events, processState } = sourceServer(Promise.resolve(), Promise.resolve());
    server.server = nativeHttp;
    server.wss = nativeWs;
    server.forceExit('SIGTERM');
    await Promise.all([response, wsClosed, httpClosed]);
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toContain('database-closed');
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(0);
  });

  it('still saves the cache and releases resources after a database completion refusal, then reports status 1', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, errors, processState, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    const refusal = 'Database shutdown completion refused: driver-completion-lost';
    (modules['./database'] as any).default.drain = async () => { throw new Error(refusal); };
    const saveCache = jest.fn(async () => undefined);
    (modules['./api/disk-cache'] as any).default.$saveCacheToDisk = saveCache;
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(saveCache).toHaveBeenCalledWith(true);
    expect(events).toEqual(['indexer-stopped', 'history-flushed', 'database-closed', 'transport-closed']);
    expect(errors).toEqual([expect.stringContaining('driver-completion-lost; saving the disk cache and releasing resources anyway')]);
    expect(processState.exitCode).toBe(1);
    // The diagnostic hold is released; only the unref'd deadline and grace remain.
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('saves the mempool also when the history refuses, and only then holds for diagnosis', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    const { server, events, errors, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./api/intelligence/time-machine/time-machine.service'] as any).timeMachineService.closeHistory = async () => { throw new Error('history-disk-full'); };
    const saveCache = jest.fn(async () => { events.push('mempool-saved'); });
    (modules['./api/disk-cache'] as any).default.$saveCacheToDisk = saveCache;
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(saveCache).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['indexer-stopped', 'mempool-saved']);
    expect(errors).toEqual([expect.stringContaining('history-disk-full')]);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('arms the off-thread backstop after the deadline and reports every step to it', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    let completeMining!: () => void;
    const mining = new Promise<void>(resolve => { completeMining = resolve; });
    const { server, backstop } = sourceServer(mining, Promise.resolve());
    server.forceExit('SIGTERM');
    for (let i = 0; i < 128; i++) await Promise.resolve();
    const constructor = Object.getPrototypeOf(server).constructor;
    expect(backstop.delayMs).toBe(constructor.SHUTDOWN_DEADLINE_MS + constructor.SHUTDOWN_BACKSTOP_GRACE_MS);
    expect(backstop.steps[backstop.steps.length - 1]).toBe('drainProducers (waiting on: indexer)');
    completeMining();
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(backstop.steps).toContain('flushHistory (waiting on: disk cache save)');
    expect(backstop.steps[backstop.steps.length - 1]).toBe('complete');
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('closes a never-ending event stream after the HTTP grace instead of holding shutdown', /** @asyncUnsafe Jest owns the test. */ async () => {
    const nativeHttp = http.createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(': keepalive\n\n');
    });
    await new Promise<void>(resolve => nativeHttp.listen(0, '127.0.0.1', resolve));
    const port = (nativeHttp.address() as { port: number }).port;
    const streamClosed = new Promise<void>((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}`, result => {
        result.resume();
        result.on('close', resolve);
      }).on('error', reject);
    });
    await once(nativeHttp, 'request');
    const { server, events, processState, shutdown } = sourceServer(Promise.resolve(), Promise.resolve());
    Object.getPrototypeOf(server).constructor.HTTP_DRAIN_GRACE_MS = 50;
    server.server = nativeHttp;
    server.forceExit('SIGTERM');
    await streamClosed;
    await shutdown();
    expect(events).toContain('warn: HTTP connections still open after 0.05 s of shutdown; closing them.');
    expect(events).toContain('database-closed');
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(0);
  });

  it('does not admit a database owner after actual startup resumes across a shutdown signal', /** @asyncUnsafe Jest owns the test. */ async () => {
    jest.useFakeTimers();
    let startupReady!: () => void;
    const startup = new Promise<void>(resolve => { startupReady = resolve; });
    const { server, events, processState, modules, shutdown } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./config'] as any).default.DATABASE = { ENABLED: true };
    (modules['./api/fractal/fractal.runtime'] as any).startFractalRuntime = () => startup;
    const acquireOwner = jest.fn();
    (modules['./database'] as any).default.getPidLock = acquireOwner;
    const startupWork = server.work.track(server.startServer());
    server.forceExit('SIGTERM');
    jest.advanceTimersByTime(6000);
    for (let i = 0; i < 128; i++) await Promise.resolve();
    expect(events).toEqual(['indexer-stopped']);
    expect(acquireOwner).not.toHaveBeenCalled();
    expect(processState.exitCode).toBeUndefined();
    startupReady();
    await startupWork;
    await shutdown();
    expect(acquireOwner).not.toHaveBeenCalled();
    expect(server.server).toBeUndefined();
    expect(server.wss).toBeUndefined();
    expect(server.timers.size).toBe(0);
    expect(processState.exit).not.toHaveBeenCalled();
    expect(processState.exitCode).toBe(0);
    expect(jest.getTimerCount()).toBe(2);
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('exits although the lock file cannot be removed: an error in the exit handler would cancel the exit', () => {
    const { server, events, modules } = sourceServer(Promise.resolve(), Promise.resolve());
    (modules['./config'] as any).default.DATABASE = { ENABLED: true };
    (modules['./database'] as any).default.releasePidLock = () => { throw new Error('EACCES: permission denied, unlink'); };
    server.server = { close: () => { events.push('http-closed'); } };
    expect(() => server.exitCleanup()).not.toThrow();
    expect(events).toEqual([expect.stringMatching(/^warn: Database lock file could not be removed: .*EACCES/), 'http-closed']);
  });
});
