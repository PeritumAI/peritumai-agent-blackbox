import { statSync } from 'node:fs';
import { readHead } from '../core/chain.js';
import { readEvents } from '../core/verify.js';
import type { Io } from '../io.js';
import { headPath, projectRoot } from '../core/paths.js';

function stamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString();
}

/** seq, full hash, UTC time, and one line to paste into a commit message or ticket. */
export function runAnchor(io: Io): number {
  const root = projectRoot(io.cwd);
  const head = readHead(root);
  const events = readEvents(root);
  const last = events.at(-1);
  if (!head && !last) {
    io.stderr.write('Black Box: no events to anchor.\n');
    return 1;
  }
  const seq = head?.seq ?? last?.seq ?? 0;
  const hash = head?.hash ?? last?.hash ?? '';
  const found = events.find((event) => event.seq === seq);
  let ts = found?.ts;
  if (!ts && head) {
    try {
      ts = statSync(headPath(root)).mtime.toISOString();
    } catch {
      ts = last?.ts;
    }
  }
  const time = stamp(ts ?? new Date(0).toISOString());
  const short = `${hash.slice(0, 16)}…`;
  io.stdout.write(`seq ${seq}\nhash ${hash}\n${time}\nBlack Box anchor: seq=${seq} hash=${short} (${time} UTC)\n`);
  return 0;
}
