import { createHash } from 'node:crypto';
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { AgentEvent } from '@peritumai/seatbelt';
import type { BlackBoxEvent, EventDraft } from './events.js';
import { logFiles } from './files.js';
import { loadConfig } from './config.js';
import { appendTrash, freshId, putBlob, readBlob, type TrashItem } from './trash-store.js';

interface Edit {
  old_string: string;
  new_string: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function editsOf(value: unknown): Edit[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const edits: Edit[] = [];
  for (const item of value) {
    const body = record(item);
    if (!body || typeof body.old_string !== 'string' || typeof body.new_string !== 'string') return undefined;
    edits.push({ old_string: body.old_string, new_string: body.new_string });
  }
  return edits;
}

function pathOf(input: unknown): string {
  const body = record(input);
  if (!body) return '';
  return text(body.file_path) || text(body.path);
}

function sameFile(left: string, right: string): boolean {
  const norm = (value: string): string => value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
  return left === right || norm(left) === norm(right);
}

function tailLines(file: string): string[] {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const take = Math.min(size, 512 * 1024);
    const buf = Buffer.alloc(take);
    readSync(fd, buf, 0, take, size - take);
    let textBody = buf.toString('utf8');
    if (size > take) {
      const cut = textBody.indexOf('\n');
      textBody = cut === -1 ? '' : textBody.slice(cut + 1);
    }
    return textBody.split('\n').filter((line) => line.length > 0);
  } finally {
    closeSync(fd);
  }
}

/** True when a Write or Delete `preToolUse` for this file is newer than the last `afterFileEdit`. */
export function pairedWithPreTool(root: string, sessionId: string, filePath: string): boolean {
  const file = logFiles(root).at(-1);
  if (!file) return false;
  let lastPre = -1;
  let lastAfter = -1;
  for (const line of tailLines(file)) {
    let event: BlackBoxEvent;
    try {
      event = JSON.parse(line) as BlackBoxEvent;
    } catch {
      continue;
    }
    if (event.sessionId !== sessionId || !sameFile(pathOf(event.input), filePath)) continue;
    if (event.hookEvent === 'preToolUse') lastPre = event.seq;
    if (event.hookEvent === 'afterFileEdit') lastAfter = event.seq;
  }
  return lastPre > lastAfter;
}

function reverseBytes(current: Buffer, edits: Edit[]): Buffer | undefined {
  let body = current.toString('utf8');
  if (!current.equals(Buffer.from(body))) return undefined;
  for (const edit of [...edits].reverse()) {
    if (edit.new_string.length === 0) return undefined;
    const at = body.indexOf(edit.new_string);
    if (at < 0) return undefined;
    body = body.slice(0, at) + edit.old_string + body.slice(at + edit.new_string.length);
  }
  return Buffer.from(body);
}

/**
 * Store the previous text of an edit that had no `preToolUse`.
 * The log event stays `{ path }` only. Edit text stays in the trash blob.
 */
export function reverseSnapshot(root: string, event: AgentEvent, draft: EventDraft, at: Date): EventDraft | undefined {
  const raw = record(event.raw);
  const filePath = pathOf(event.input) || text(raw?.file_path);
  if (!filePath || pairedWithPreTool(root, event.sessionId, filePath)) return undefined;
  const edits = editsOf(raw?.edits);
  if (!edits) return undefined;
  let size = 0;
  try {
    const st = lstatSync(filePath);
    if (!st.isFile()) return undefined;
    size = st.size;
  } catch {
    return undefined;
  }
  const limit = loadConfig({ projectRoot: root }).settings.snapshotMaxFileBytes;
  if (size > limit) return undefined;
  const current = readFileSync(filePath);
  const previous = reverseBytes(current, edits);
  if (!previous || previous.length > limit) return undefined;
  const afterSha = createHash('sha256').update(current).digest('hex');
  const blob = putBlob(root, previous);
  const id = freshId(root);
  const row: TrashItem = {
    id,
    ts: at.toISOString(),
    kind: 'reverse-edit',
    originalPath: filePath,
    sha256: blob.sha256,
    afterSha,
    size: blob.size,
    sessionId: event.sessionId,
  };
  appendTrash(root, [row]);
  return {
    v: 1,
    ...(draft.ts ? { ts: draft.ts } : {}),
    agent: draft.agent,
    sessionId: draft.sessionId,
    cwd: draft.cwd,
    kind: 'snapshot',
    hookEvent: 'afterFileEdit',
    ...(draft.tool ? { tool: draft.tool } : {}),
    reason: `Black Box saved the previous text of ${filePath} to the 7-day trash (${id}).`,
    snapshotIds: [id],
    input: { path: filePath, sha256: blob.sha256 },
  };
}

function destOf(original: string, project: string, to: string | undefined): string {
  if (!to) return original;
  const rel = path.relative(project, original);
  const name = rel.startsWith('..') || path.isAbsolute(rel) ? path.basename(original) : rel;
  return path.join(to, name);
}

/** Put the previous text back. Refuses when the file changed after the edit, unless `--force`. */
export function restoreReverse(
  root: string,
  item: TrashItem,
  opts: { to?: string; force: boolean },
): { ok: true } | { ok: false; error: string } {
  const bytes = item.sha256 ? readBlob(root, item.sha256) : undefined;
  if (!bytes) return { ok: false, error: `the saved bytes for ${item.id} are missing` };
  let current: Buffer | undefined;
  try {
    current = readFileSync(item.originalPath);
  } catch {
    current = undefined;
  }
  const hash = current ? createHash('sha256').update(current).digest('hex') : '';
  if (item.afterSha && hash !== item.afterSha && !opts.force) {
    return { ok: false, error: `${item.originalPath} changed since this edit was saved. Pass --force to overwrite.` };
  }
  const dest = destOf(item.originalPath, root, opts.to);
  if (opts.to && dest !== item.originalPath) {
    try {
      lstatSync(dest);
      if (!opts.force) return { ok: false, error: `${dest} already exists. Pass --force to overwrite.` };
    } catch {
      // The copy destination is free.
    }
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
  return { ok: true };
}
