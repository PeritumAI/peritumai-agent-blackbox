import { chmodSync, closeSync, fstatSync, ftruncateSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Head } from './events.js';
import { headFromLastLine, logFiles, privateFile } from './files.js';
import { logDir } from './paths.js';

export interface TornDebris {
  file: string;
  full: string;
  offset: number;
  fragment: Buffer;
  lastSeq: number;
  /** HEAD still names the complete line before this fragment. */
  recoverable: boolean;
}

function tornBytes(file: string): { offset: number; fragment: Buffer } | undefined {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    if (size === 0) return undefined;
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    if (last[0] === 0x0a) return undefined;
    let pos = size;
    while (pos > 0) {
      const take = Math.min(64 * 1024, pos);
      const start = pos - take;
      const buf = Buffer.alloc(take);
      readSync(fd, buf, 0, take, start);
      const nl = buf.lastIndexOf(0x0a);
      if (nl !== -1) {
        const offset = start + nl + 1;
        const fragment = Buffer.alloc(size - offset);
        if (fragment.length === 0) return undefined;
        readSync(fd, fragment, 0, fragment.length, offset);
        return { offset, fragment };
      }
      pos = start;
    }
    const fragment = Buffer.alloc(size);
    readSync(fd, fragment, 0, size, 0);
    return { offset: 0, fragment };
  } finally {
    closeSync(fd);
  }
}

function parses(fragment: Buffer): boolean {
  try {
    const parsed = JSON.parse(fragment.toString('utf8')) as { seq?: unknown; hash?: unknown };
    return typeof parsed.seq === 'number' && typeof parsed.hash === 'string';
  } catch {
    return false;
  }
}

/** A trailing partial line. A fragment that parses as an event is not debris. */
export function findTorn(root: string, head: Head | undefined): TornDebris | undefined {
  for (const full of logFiles(root)) {
    const span = tornBytes(full);
    if (!span || parses(span.fragment)) continue;
    const base = path.basename(full);
    const last = headFromLastLine(full);
    const aboutThisFile = !head || head.file === base;
    if (!aboutThisFile) continue;
    const recoverable = !head || (last !== undefined && head.seq === last.seq && head.hash === last.hash);
    return {
      file: base,
      full,
      offset: span.offset,
      fragment: span.fragment,
      lastSeq: last?.seq ?? 0,
      recoverable,
    };
  }
  return undefined;
}

/** Move crash debris aside. Returns the file name under `log/torn/`. */
export function moveTorn(root: string, torn: TornDebris): string {
  const seq = torn.lastSeq + 1;
  const name = `${torn.file}-${seq}.txt`;
  const dir = path.join(logDir(root), 'torn');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') {
    try {
      chmodSync(dir, 0o700);
    } catch {
      // POSIX modes are best-effort.
    }
  }
  const dest = path.join(dir, name);
  writeFileSync(dest, torn.fragment, { mode: 0o600 });
  privateFile(dest);
  const fd = openSync(torn.full, 'r+');
  try {
    ftruncateSync(fd, torn.offset);
  } finally {
    closeSync(fd);
  }
  return name;
}
