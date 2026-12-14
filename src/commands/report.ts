import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ParsedArgs } from '../args.js';
import { now } from '../core/clock.js';
import { privateFile } from '../core/files.js';
import { projectRoot, reportsDir } from '../core/paths.js';
import { readTrash } from '../core/trash-store.js';
import { readEvents, verifyChain } from '../core/verify.js';
import type { Io } from '../io.js';
import { version } from '../version.js';
import { parseSince } from './log.js';
import { renderReport } from '../report/html.js';

export function openCommand(file: string, platform: NodeJS.Platform = process.platform): { cmd: string; args: string[] } {
  if (platform === 'win32') return { cmd: 'cmd.exe', args: ['/d', '/s', '/c', 'start', '', file] };
  if (platform === 'darwin') return { cmd: 'open', args: [file] };
  return { cmd: 'xdg-open', args: [file] };
}

function openReport(file: string): void {
  const spec = openCommand(file);
  const child = execFile(spec.cmd, spec.args, { windowsHide: true });
  child.unref();
  child.on('error', () => undefined);
}

function latestSession(events: { sessionId: string }[]): string | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const id = events[i]?.sessionId;
    if (id) return id;
  }
  return undefined;
}

/** Keep one session, plus session-less recoveries that landed inside its seq range. */
function keepSession<T extends { sessionId: string; seq: number }>(events: T[], id: string): T[] {
  const members = events.filter((event) => event.sessionId === id);
  const first = members[0];
  const last = members.at(-1);
  if (!first || !last) return [];
  return events.filter((event) => event.sessionId === id || (event.sessionId === '' && event.seq >= first.seq && event.seq <= last.seq));
}

function safePart(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  return cleaned.length > 0 ? cleaned : 'session';
}

/** Write a self-contained HTML incident report. Default scope is the latest session. */
export function runReport(parsed: ParsedArgs, io: Io): number {
  const sinceText = parsed.flags.since;
  const since = typeof sinceText === 'string' ? parseSince(sinceText, now()) : undefined;
  if (typeof sinceText === 'string' && !since) {
    io.stderr.write('Black Box: --since expects 30m, 2h, 1d, or an ISO time.\n');
    return 1;
  }
  const root = projectRoot(io.cwd);
  let events = readEvents(root, since ? { since } : {});
  const sessionFlag = parsed.flags.session;
  if (typeof sessionFlag === 'string') events = keepSession(events, sessionFlag);
  else if (parsed.flags.all !== true) {
    const id = latestSession(events);
    if (id) events = keepSession(events, id);
  }
  if (events.length === 0) {
    io.stderr.write('Black Box: no events in that range.\n');
    return 1;
  }
  const html = renderReport(events, {
    project: root,
    verifyResult: verifyChain(root),
    trashIndex: readTrash(root),
    generatedAt: now(),
    version,
  });
  const outFlag = parsed.flags.out;
  const day = now().toISOString().slice(0, 10);
  const session = safePart(typeof sessionFlag === 'string' ? sessionFlag : events[0]?.sessionId || 'all');
  const dest = typeof outFlag === 'string' ? path.resolve(io.cwd, outFlag) : path.join(reportsDir(root), `${session}-${day}.html`);
  mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
  writeFileSync(dest, html, { mode: 0o600 });
  privateFile(dest);
  io.stdout.write(`Black Box: wrote ${dest}\n`);
  if (parsed.flags.open === true) openReport(dest);
  return 0;
}
