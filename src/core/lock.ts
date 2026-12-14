import { closeSync, fsyncSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { errorCode, ensureStore, privateFile, sleepMs } from './files.js';
import { lockPath } from './paths.js';

export interface LockInfo {
  brokeStale: boolean;
}

/**
 * Exclusive lock via `open` with `wx`. Waits up to `waitMs` (wall clock) with 10–50 ms jitter.
 * A lock older than `staleMs` on the injected clock is removed. Timeout returns `{ ok: false }`
 * and does not run `fn`.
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
      if (isStale(file, opts.now(), opts.staleMs)) {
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
