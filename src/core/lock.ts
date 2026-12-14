import { spawnSync } from 'node:child_process';
import { closeSync, fsyncSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { errorCode, ensureStore, privateFile, sleepMs } from './files.js';
import { lockPath } from './paths.js';

export interface LockInfo {
  brokeStale: boolean;
}

/**
 * Exclusive lock via `open` with `wx`. Waits up to `waitMs` (wall clock) with 10–50 ms jitter.
 * A lock older than `staleMs` on the injected clock is removed. A lock whose pid is not
 * running is removed at once. Timeout returns `{ ok: false }` and does not run `fn`.
 */
export function withLock<T>(
  fn: (info: LockInfo) => T,
  opts: { root: string; waitMs: number; staleMs: number; now: () => Date },
): { ok: true; value: T } | { ok: false } {
  ensureStore(opts.root);
  const file = lockPath(opts.root);
  const deadline = Date.now() + opts.waitMs;
  let brokeStale = false;
  for (;;) {
    let fd: number;
    try {
      fd = openSync(file, 'wx', 0o600);
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error;
      if (holderGone(file) || isStale(file, opts.now(), opts.staleMs)) {
        try {
          unlinkSync(file);
          brokeStale = true;
          continue;
        } catch {
          // Still held. Wait with the others.
        }
      }
      const left = deadline - Date.now();
      if (left <= 0) return { ok: false };
      sleepMs(Math.min(left, 10 + Math.floor(Math.random() * 41)));
      continue;
    }
    try {
      writeSync(fd, `${process.pid}\n${opts.now().toISOString()}\n`);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    privateFile(file);
    try {
      return { ok: true, value: fn({ brokeStale }) };
    } finally {
      try {
        unlinkSync(file);
      } catch {
        // The lock file is already gone.
      }
    }
  }
}

/**
 * `process.kill(pid, 0)` throws ESRCH when that process is gone.
 * A file with no finished pid line is still being written, so the age rule decides.
 * On Windows that ESRCH is sometimes wrong for a live process, so tasklist confirms it.
 * The pid is read again afterwards: a new holder may have replaced the file during the check.
 */
function holderGone(file: string): boolean {
  const pid = finishedPid(file);
  if (pid === undefined || !pidGone(pid)) return false;
  return finishedPid(file) === pid;
}

function finishedPid(file: string): number | undefined {
  try {
    const text = readFileSync(file, 'utf8');
    const newline = text.indexOf('\n');
    if (newline <= 0) return undefined;
    const pid = Number(text.slice(0, newline).trim());
    if (!Number.isInteger(pid) || pid <= 0) return undefined;
    return pid;
  } catch {
    return undefined;
  }
}

function pidGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (errorCode(error) !== 'ESRCH') return false;
    if (process.platform === 'win32' && windowsStillRunning(pid)) return false;
    return true;
  }
}

function windowsStillRunning(pid: number): boolean {
  try {
    const result = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
      windowsHide: true,
      timeout: 2000,
      encoding: 'utf8',
    });
    if (result.error || result.status !== 0) return true;
    return `${result.stdout ?? ''}`.includes(`"${pid}"`);
  } catch {
    return true;
  }
}

function isStale(file: string, now: Date, staleMs: number): boolean {
  try {
    const lines = readFileSync(file, 'utf8').split(/\n/).map((line) => line.trim()).filter((line) => line.length > 0);
    const ts = Date.parse(lines[1] ?? '');
    if (!Number.isNaN(ts)) return now.getTime() - ts > staleMs;
  } catch {
    // The holder may still be writing the pid line. Use mtime below.
  }
  try {
    return now.getTime() - statSync(file).mtimeMs > staleMs;
  } catch {
    return false;
  }
}
