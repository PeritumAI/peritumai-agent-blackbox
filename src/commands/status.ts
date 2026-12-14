import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import path from 'node:path';
import { claudeCodeVersion, isBlackBoxHook } from '@peritumai/seatbelt';
import { CLAUDE_HOOKS } from '../agents/claude-install.js';
import { CURSOR_HOOKS } from '../agents/cursor-install.js';
import { claudeVersionLine } from '../agents/claude-note.js';
import { eventHash, readHead } from '../core/chain.js';
import type { BlackBoxEvent } from '../core/events.js';
import { mismatchedHooks, readFingerprints } from '../core/fingerprint.js';
import { errorCode, logFiles } from '../core/files.js';
import { projectRoot } from '../core/paths.js';
import { trashBytes } from '../core/trash-maintain.js';
import { readTrash } from '../core/trash-store.js';
import { readEvents } from '../core/verify.js';
import type { Io } from '../io.js';

function ours(group: unknown): boolean {
  if (isBlackBoxHook(group)) return true;
  if (typeof group === 'object' && group !== null && Array.isArray((group as { hooks?: unknown }).hooks)) {
    return (group as { hooks: unknown[] }).hooks.some((hook) => isBlackBoxHook(hook));
  }
  return false;
}

function coverage(file: string, expected: string[]): { any: boolean; missing: string[] } {
  const present = new Set<string>();
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { hooks?: unknown };
    const hooks = parsed.hooks;
    if (typeof hooks !== 'object' || hooks === null) return { any: false, missing: expected };
    for (const [name, list] of Object.entries(hooks)) {
      if (!Array.isArray(list) || !list.some((group) => ours(group))) continue;
      present.add(name);
    }
  } catch {
    return { any: false, missing: expected };
  }
  return { any: present.size > 0, missing: expected.filter((name) => !present.has(name)) };
}

function fingerprintText(root: string): string {
  const fingerprints = readFingerprints(root);
  if (fingerprints.length === 0) return 'none';
  return mismatchedHooks(root).length === 0 ? 'matches' : 'changed';
}

function tailText(file: string): string {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const take = Math.min(size, 1024 * 1024);
    const buf = Buffer.alloc(take);
    readSync(fd, buf, 0, take, size - take);
    let text = buf.toString('utf8');
    if (size > take) {
      const cut = text.indexOf('\n');
      text = cut === -1 ? '' : text.slice(cut + 1);
    }
    return text;
  } finally {
    closeSync(fd);
  }
}

function asEvent(value: unknown): BlackBoxEvent | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const event = value as BlackBoxEvent;
  if (event.v !== 1 || typeof event.seq !== 'number' || typeof event.hash !== 'string') return undefined;
  return event;
}

/** Hash-check the last 100 events, not the whole log. */
function tailStatus(root: string): string {
  const events: BlackBoxEvent[] = [];
  const files = logFiles(root);
  for (let i = files.length - 1; i >= 0 && events.length < 100; i -= 1) {
    const file = files[i];
    if (!file) continue;
    try {
      const parsed: BlackBoxEvent[] = [];
      for (const line of tailText(file).split('\n')) {
        if (line.length === 0) continue;
        try {
          const event = asEvent(JSON.parse(line) as unknown);
          if (event) parsed.push(event);
        } catch {
          return 'broken (unparseable line)';
        }
      }
      events.unshift(...parsed);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') return 'broken (could not read the log)';
    }
  }
  const window = events.slice(-100);
  for (let i = 0; i < window.length; i += 1) {
    const event = window[i];
    if (!event) continue;
    const { hash, ...body } = event;
    if (eventHash(body) !== hash) return `broken at seq ${event.seq}`;
    const previous = i === 0 ? undefined : window[i - 1];
    if (previous && event.seq !== previous.seq + 1) return `broken at seq ${event.seq}`;
  }
  const head = readHead(root);
  const last = window.at(-1);
  if (head && last && head.seq !== last.seq) return 'HEAD does not match the last event';
  return `ok (last ${window.length})`;
}

/** Hooks, Claude Code version, fingerprint, log, chain tail, trash, and the last event time. */
export async function runStatus(io: Io, versionDeps?: Parameters<typeof claudeCodeVersion>[0]): Promise<number> {
  const root = projectRoot(io.cwd);
  const claudeFile = path.join(root, '.claude', 'settings.json');
  const cursorFile = path.join(root, '.cursor', 'hooks.json');
  const claude = coverage(claudeFile, CLAUDE_HOOKS.map((spec) => spec.name));
  const cursor = coverage(cursorFile, CURSOR_HOOKS.map((spec) => spec.name));
  let hooks = 'installed';
  let fingerprint = fingerprintText(root);
  let exit = 0;
  const found = claude.any ? claude : cursor;
  if (!claude.any && !cursor.any) {
    hooks = 'not installed';
    fingerprint = 'n/a';
  } else if (!cursor.any || !claude.any) {
    if (found.missing.length > 0) {
      hooks = `incomplete (missing: ${found.missing.join(', ')})`;
      exit = 1;
    }
  } else {
    const parts = [
      claude.missing.length > 0 ? `claude incomplete (missing: ${claude.missing.join(', ')})` : 'claude installed',
      cursor.missing.length > 0 ? `cursor incomplete (missing: ${cursor.missing.join(', ')})` : 'cursor installed',
    ];
    hooks = parts.join('; ');
    if (claude.missing.length > 0 || cursor.missing.length > 0) exit = 1;
  }
  const version = await claudeCodeVersion(versionDeps);
  const events = readEvents(root);
  const trash = readTrash(root);
  const last = events.at(-1)?.ts ?? 'none';
  io.stdout.write(`hooks: ${hooks}\n`);
  io.stdout.write(`${claudeVersionLine(version)}\n`);
  io.stdout.write(`fingerprint: ${fingerprint}\n`);
  io.stdout.write(`events: ${events.length}\n`);
  io.stdout.write(`chain: ${tailStatus(root)}\n`);
  io.stdout.write(`trash: ${trash.length} items, ${trashBytes(root)} bytes\n`);
  io.stdout.write(`last event: ${last}\n`);
  return exit;
}
