import { createHash, randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson } from './canonical.js';
import { now as wallClock } from './clock.js';
import { loadConfig, type BlackBoxSettings } from './config.js';
import { GENESIS, type BlackBoxEvent, type EventDraft, type Head } from './events.js';
import { ensureStore, errorCode, headFromLastLine, logFiles, privateFile, sleepMs } from './files.js';
import { withLock } from './lock.js';
import { headPath, logDir, pendingDir } from './paths.js';
import { prepareDraft } from './prepare.js';
import { findTorn, moveTorn } from './torn.js';

export { GENESIS };

export interface AppendOptions {
  root: string;
  now?: () => Date;
  settings?: Partial<BlackBoxSettings>;
}

export type AppendResult = { ok: true; seq: number; hash: string } | { ok: false; pending: true };

/** `sha256(prevHash + canonicalJson(event without hash))`. Genesis prevHash is 64 zeros. */
export function eventHash(body: Omit<BlackBoxEvent, 'hash'>): string {
  return createHash('sha256').update(body.prevHash + canonicalJson(body), 'utf8').digest('hex');
}

function seal(draft: EventDraft, seq: number, prevHash: string): BlackBoxEvent {
  const body: Omit<BlackBoxEvent, 'hash'> = {
    v: 1,
    seq,
    ts: draft.ts ?? new Date(0).toISOString(),
    agent: draft.agent,
    sessionId: draft.sessionId,
    cwd: draft.cwd,
    kind: draft.kind,
    prevHash,
    ...(draft.hookEvent ? { hookEvent: draft.hookEvent } : {}),
    ...(draft.tool ? { tool: draft.tool } : {}),
    ...(draft.input !== undefined ? { input: draft.input } : {}),
    ...(draft.output ? { output: draft.output } : {}),
    ...(draft.decision ? { decision: draft.decision } : {}),
    ...(draft.ruleId ? { ruleId: draft.ruleId } : {}),
    ...(draft.reason !== undefined ? { reason: draft.reason } : {}),
    ...(draft.snapshotIds ? { snapshotIds: draft.snapshotIds } : {}),
    ...(draft.prompt !== undefined ? { prompt: draft.prompt } : {}),
    ...(draft.masked ? { masked: draft.masked } : {}),
  };
  return { ...body, hash: eventHash(body) };
}

function errorDraft(root: string, reason: string, agent: EventDraft['agent'], ts: string): EventDraft {
  return { v: 1, ts, agent, sessionId: '', cwd: root, kind: 'blackbox_error', reason };
}

export function readHead(root: string): Head | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(headPath(root), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const head = parsed as Partial<Head>;
    if (typeof head.seq !== 'number' || typeof head.hash !== 'string' || typeof head.file !== 'string') return undefined;
    return { seq: head.seq, hash: head.hash, file: head.file };
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    return undefined;
  }
}

function writeHead(root: string, head: Head): void {
  const dest = headPath(root);
  const tmp = path.join(logDir(root), `HEAD.${process.pid}.tmp`);
  const fd = openSync(tmp, 'w', 0o600);
  try {
    writeSync(fd, `${canonicalJson(head)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  privateFile(tmp);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      renameSync(tmp, dest);
      privateFile(dest);
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code !== 'EPERM' && code !== 'EEXIST' && code !== 'EBUSY') throw error;
      if (attempt === 4) throw error;
      try {
        unlinkSync(dest);
      } catch {
        // The destination may already be gone. Retry the rename.
      }
      sleepMs(20);
    }
  }
}

function recoveredHead(root: string): { head?: Head; rebuilt: boolean } {
  const existing = readHead(root);
  if (!existing) {
    const lastFile = logFiles(root).at(-1);
    if (!lastFile) return { rebuilt: false };
    const tail = headFromLastLine(lastFile);
    if (!tail) return { rebuilt: false };
    return { head: { seq: tail.seq, hash: tail.hash, file: path.basename(lastFile) }, rebuilt: true };
  }
  const tail = headFromLastLine(path.join(logDir(root), existing.file));
  if (tail && tail.seq > existing.seq) return { head: { seq: tail.seq, hash: tail.hash, file: existing.file }, rebuilt: true };
  return { head: existing, rebuilt: false };
}

function pendingPaths(root: string): string[] {
  try {
    return readdirSync(pendingDir(root))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => path.join(pendingDir(root), name));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return [];
    throw error;
  }
}

function readPending(root: string): { file: string; draft: EventDraft }[] {
  const rows: { file: string; draft: EventDraft }[] = [];
  for (const file of pendingPaths(root)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null) rows.push({ file, draft: parsed as EventDraft });
    } catch {
      rows.push({
        file,
        draft: errorDraft(root, 'pending event unparseable', 'claude-code', new Date(0).toISOString()),
      });
    }
  }
  rows.sort((a, b) => (a.draft.ts ?? '').localeCompare(b.draft.ts ?? '') || a.file.localeCompare(b.file));
  return rows;
}

function writePending(root: string, draft: EventDraft): void {
  ensureStore(root);
  const name = `${Date.now()}-${process.pid}-${randomBytes(4).toString('hex')}.json`;
  const file = path.join(pendingDir(root), name);
  writeFileSync(file, `${canonicalJson(draft)}\n`, { mode: 0o600 });
  privateFile(file);
}

interface OpenFile {
  fd: number;
  file: string;
}

function writeBatch(root: string, drafts: EventDraft[], head: Head | undefined, day: string): BlackBoxEvent {
  let seq = head?.seq ?? 0;
  let prevHash = head?.hash ?? GENESIS;
  const fileName = `${day}.jsonl`;
  const full = path.join(logDir(root), fileName);
  const opened = new Map<string, OpenFile>();
  let last: BlackBoxEvent | undefined;
  try {
    for (const draft of drafts) {
      seq += 1;
      const event = seal(draft, seq, prevHash);
      let slot = opened.get(full);
      if (!slot) {
        slot = { fd: openSync(full, 'a', 0o600), file: full };
        opened.set(full, slot);
      }
      writeSync(slot.fd, `${canonicalJson(event)}\n`);
      prevHash = event.hash;
      last = event;
    }
    for (const slot of opened.values()) fsyncSync(slot.fd);
  } finally {
    for (const slot of opened.values()) closeSync(slot.fd);
  }
  privateFile(full);
  if (!last) {
    return seal(errorDraft(root, 'empty batch', 'claude-code', drafts[0]?.ts ?? new Date(0).toISOString()), 0, GENESIS);
  }
  writeHead(root, { seq: last.seq, hash: last.hash, file: fileName });
  return last;
}

function settingsFor(root: string, override: Partial<BlackBoxSettings> | undefined): BlackBoxSettings {
  const loaded = loadConfig({ projectRoot: root });
  return { ...loaded.settings, ...override };
}

/**
 * Assign seq and hash, append to today's UTC file, fsync, then write HEAD.
 * Pending events are drained first, in `ts` order, and are not masked again.
 * Lock timeout writes the new events to `pending/` already masked.
 */
export function appendEvents(events: EventDraft[], opts: AppendOptions): AppendResult {
  if (events.length === 0) return { ok: true, seq: readHead(opts.root)?.seq ?? 0, hash: readHead(opts.root)?.hash ?? GENESIS };
  const clock = opts.now ?? wallClock;
  const settings = settingsFor(opts.root, opts.settings);
  const prepared = events.map((event) => prepareDraft(event, settings, clock));
  const held = withLock(
    (info) => {
      const day = clock().toISOString().slice(0, 10);
      const torn = findTorn(opts.root, readHead(opts.root));
      const moved = torn?.recoverable ? moveTorn(opts.root, torn) : undefined;
      const recovered = recoveredHead(opts.root);
      const batch: EventDraft[] = [];
      if (info.brokeStale) {
        batch.push(prepareDraft(errorDraft(opts.root, 'stale lock broken', prepared[0]?.agent ?? 'claude-code', clock().toISOString()), settings, clock));
      }
      if (moved) {
        batch.push(prepareDraft(errorDraft(opts.root, `torn line moved to log/torn/${moved}`, prepared[0]?.agent ?? 'claude-code', clock().toISOString()), settings, clock));
      }
      const waiting = readPending(opts.root);
      for (const row of waiting) batch.push(row.draft.kind === 'blackbox_error' && row.draft.reason === 'pending event unparseable' ? prepareDraft(row.draft, settings, clock) : row.draft);
      if (recovered.rebuilt && recovered.head) {
        batch.push(prepareDraft(errorDraft(opts.root, 'HEAD rebuilt', prepared[0]?.agent ?? 'claude-code', clock().toISOString()), settings, clock));
      }
      batch.push(...prepared);
      const last = writeBatch(opts.root, batch, recovered.head, day);
      for (const row of waiting) {
        try {
          unlinkSync(row.file);
        } catch {
          // A missing pending file was already drained.
        }
      }
      return last;
    },
    { root: opts.root, waitMs: settings.lockWaitMs, staleMs: settings.staleLockMs, now: clock },
  );
  if (!held.ok) {
    for (const draft of prepared) writePending(opts.root, draft);
    return { ok: false, pending: true };
  }
  return { ok: true, seq: held.value.seq, hash: held.value.hash };
}
