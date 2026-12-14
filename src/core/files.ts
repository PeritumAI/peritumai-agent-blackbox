import { chmodSync, closeSync, fstatSync, mkdirSync, openSync, readSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { blackboxDir, logDir, pendingDir } from './paths.js';

const pause = new Int32Array(new SharedArrayBuffer(4));

export function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') return error.code;
  return undefined;
}

/** Wall-clock pause. The injected clock is not used here, so a frozen clock cannot spin. */
export function sleepMs(ms: number): void {
  if (ms > 0) Atomics.wait(pause, 0, 0, ms);
}

function tighten(target: string, mode: number): void {
  if (process.platform === 'win32') return;
  try {
    chmodSync(target, mode);
  } catch {
    // POSIX permissions are best-effort. Windows has no 0700/0600 mode bits.
  }
}

export function ensureStore(root: string): void {
  for (const dir of [blackboxDir(root), logDir(root), pendingDir(root)]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    tighten(dir, 0o700);
  }
}

export function privateFile(file: string): void {
  tighten(file, 0o600);
}

export function logFiles(root: string): string[] {
  let names: string[] = [];
  try {
    names = readdirSync(logDir(root));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return [];
    throw error;
  }
  return names
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort()
    .map((name) => path.join(logDir(root), name));
}

/** Last complete line, reading only the tail. A line split by the window is dropped. */
export function lastCompleteLine(file: string): string | undefined {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    if (size === 0) return undefined;
    const take = Math.min(size, 128 * 1024);
    const buf = Buffer.alloc(take);
    const start = size - take;
    readSync(fd, buf, 0, take, start);
    let text = buf.toString('utf8');
    if (start > 0) {
      const cut = text.indexOf('\n');
      text = cut === -1 ? '' : text.slice(cut + 1);
    }
    const lines = text.split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line.length > 0);
    return lines.at(-1);
  } finally {
    closeSync(fd);
  }
}

/** Seq and hash of the last complete line. Missing or unreadable files return undefined. */
export function headFromLastLine(file: string): { seq: number; hash: string } | undefined {
  try {
    const line = lastCompleteLine(file);
    if (!line) return undefined;
    const event = JSON.parse(line) as { seq?: unknown; hash?: unknown };
    if (typeof event.seq !== 'number' || typeof event.hash !== 'string') return undefined;
    return { seq: event.seq, hash: event.hash };
  } catch {
    return undefined;
  }
}
