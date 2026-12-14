import { lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { appendEvents } from './chain.js';
import { loadConfig } from './config.js';
import { trashDir } from './paths.js';
import { applyGit } from './trash-git.js';
import { blobFile, ensureTrash, readBlob, readTrash, writeTrash, type TrashFile, type TrashItem } from './trash-store.js';

function place(original: string, project: string, to: string | undefined): string {
  if (!to) return original;
  const rel = path.relative(project, original);
  const name = rel.startsWith('..') || path.isAbsolute(rel) ? path.basename(original) : rel;
  return path.join(to, name);
}

function occupied(file: string): boolean {
  try {
    lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

function writeCopy(dest: string, bytes: Buffer, force: boolean): string | undefined {
  if (occupied(dest) && !force) return `${dest} already exists. Pass --force to overwrite.`;
  mkdirSync(path.dirname(dest), { recursive: true });
  if (occupied(dest) && force) unlinkSync(dest);
  writeFileSync(dest, bytes);
  return undefined;
}

function writeLink(dest: string, link: string, force: boolean): string | undefined {
  if (occupied(dest) && !force) return `${dest} already exists. Pass --force to overwrite.`;
  mkdirSync(path.dirname(dest), { recursive: true });
  if (occupied(dest) && force) unlinkSync(dest);
  try {
    symlinkSync(link, dest);
  } catch {
    symlinkSync(link, dest, 'file');
  }
  return undefined;
}

function filesOf(item: TrashItem): TrashFile[] {
  return [...(item.files ?? []), ...(item.untracked ?? [])];
}

export function restoreTrash(root: string, id: string, opts: { to?: string; force: boolean; at: Date }): { ok: true } | { ok: false; error: string } {
  const item = readTrash(root).find((row) => row.id === id);
  if (!item) return { ok: false, error: `no trash item ${id}` };
  if (item.skipped) return { ok: false, error: `${id} was skipped (${item.skipped}) and has nothing to restore` };
  const dests: { dest: string; file?: TrashFile; sha?: string }[] = [];
  if (item.kind === 'file' && item.sha256) dests.push({ dest: place(item.originalPath, root, opts.to), sha: item.sha256 });
  for (const file of filesOf(item)) {
    if (file.skipped || (!file.sha256 && !file.link)) continue;
    dests.push({ dest: place(file.path, root, opts.to), file, ...(file.sha256 ? { sha: file.sha256 } : {}) });
  }
  for (const row of dests) {
    if (occupied(row.dest) && !opts.force) return { ok: false, error: `${row.dest} already exists. Pass --force to overwrite.` };
  }
  for (const row of dests) {
    if (row.file?.link) {
      const error = writeLink(row.dest, row.file.link, opts.force);
      if (error) return { ok: false, error };
      continue;
    }
    const bytes = row.sha ? readBlob(root, row.sha) : undefined;
    if (!bytes) return { ok: false, error: `the saved bytes for ${id} are missing` };
    const error = writeCopy(row.dest, bytes, opts.force);
    if (error) return { ok: false, error };
  }
  if (item.kind === 'git-patch' && !opts.to) {
    const error = applyGit(root, item, opts.force);
    if (error) return { ok: false, error };
  }
  appendEvents(
    [{ v: 1, ts: opts.at.toISOString(), agent: 'claude-code', sessionId: item.sessionId, cwd: root, kind: 'restore', reason: `restored ${id}`, snapshotIds: [id] }],
    { root },
  );
  return { ok: true };
}

function shas(item: TrashItem): string[] {
  return [item.sha256, item.patchSha, ...filesOf(item).map((file) => file.sha256)].filter((sha): sha is string => typeof sha === 'string');
}

export function purgeTrash(root: string, at: Date, olderMs: number, maxBytes: number): number {
  const items = readTrash(root);
  const drop = new Set<string>();
  const sorted = [...items].sort((a, b) => a.ts.localeCompare(b.ts));
  for (const item of sorted) {
    const ts = Date.parse(item.ts);
    if (Number.isFinite(ts) && at.getTime() - ts >= olderMs) drop.add(item.id);
  }
  const weight = (item: TrashItem): number => (item.skipped ? 0 : item.size);
  let used = sorted.filter((item) => !drop.has(item.id)).reduce((sum, item) => sum + weight(item), 0);
  for (const item of sorted) {
    if (drop.has(item.id) || used <= maxBytes) continue;
    drop.add(item.id);
    used -= weight(item);
  }
  if (drop.size === 0) return 0;
  const kept = items.filter((item) => !drop.has(item.id));
  const live = new Set(kept.flatMap((item) => shas(item)));
  for (const item of items) {
    if (!drop.has(item.id)) continue;
    for (const sha of shas(item)) {
      if (live.has(sha)) continue;
      try {
        unlinkSync(blobFile(root, sha));
      } catch {
        // The blob was already removed.
      }
    }
    try {
      unlinkSync(path.join(trashDir(root), 'patches', `${item.id}.patch`));
    } catch {
      // This item had no patch file.
    }
  }
  writeTrash(root, kept);
  return drop.size;
}

export function maybePurge(root: string, at = new Date()): void {
  const stamp = path.join(trashDir(root), 'last-purge');
  try {
    const then = Date.parse(readFileSync(stamp, 'utf8').trim());
    if (Number.isFinite(then) && at.getTime() - then < 60 * 60 * 1000) return;
  } catch {
    // No stamp yet. Purge once, then record the time.
  }
  const settings = loadConfig({ projectRoot: root }).settings;
  const removed = purgeTrash(root, at, settings.trashRetentionDays * 86_400_000, settings.trashMaxBytes);
  try {
    writeFileSync(path.join(ensureTrash(root), 'last-purge'), `${at.toISOString()}\n`, { mode: 0o600 });
  } catch {
    // The next hook will try again.
  }
  if (removed > 0) {
    appendEvents(
      [{ v: 1, agent: 'claude-code', sessionId: '', cwd: root, kind: 'notification', reason: `Black Box purged ${removed} trash item${removed === 1 ? '' : 's'}.` }],
      { root },
    );
  }
}

export function trashBytes(root: string): number {
  return readTrash(root).reduce((sum, item) => sum + (item.skipped ? 0 : item.size), 0);
}

export function removeStore(root: string): void {
  rmSync(path.join(root, '.blackbox'), { recursive: true, force: true });
}
