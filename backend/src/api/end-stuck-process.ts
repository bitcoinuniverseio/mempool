/**
 * Ends a process whose own work is stuck, so that the service manager starts a new one.
 *
 * process.exit() is not enough. It waits for the file workers, and one of them held in
 * a slow disk sync keeps the process alive. It also stops the worker threads first, and
 * with them the shutdown backstop. On 2026-12-24 a backend with four workers in a disk
 * sync was still running after its thirty minute limit. A signal needs neither.
 */
export function endStuckProcess(): void {
  process.kill(process.pid, 'SIGKILL');
}
