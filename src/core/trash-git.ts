import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { BlackBoxSettings } from './config.js';
import { trashDir } from './paths.js';
import { appendTrash, ensureTrash, freshId, putBlob, readBlob, type SnapshotSkip, type TrashFile, type TrashItem } from './trash-store.js';

function git(root: string, args: string[]): { ok: boolean; text: string; bytes: Buffer; missing: boolean } {
  const result = spawnSync('git', args, {
    cwd: root,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  const missing = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
  const bytes = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.alloc(0);
  return { ok: result.status === 0, text: bytes.toString('utf8'), bytes, missing };
}

function listed(root: string, rel: string, maxFile: number): TrashFile {
  const full = path.resolve(root, rel);
  const st = lstatSync(full);
  if (st.isSymbolicLink()) {
    const link = readlinkSync(full);
    return { path: full, size: Buffer.byteLength(link), link };
  }
  if (!st.isFile()) return { path: full, size: 0, skipped: 'too-large' };
  if (st.size > maxFile) return { path: full, size: st.size, skipped: 'too-large' };
  const blob = putBlob(root, readFileSync(full));
  return { path: full, sha256: blob.sha256, size: blob.size };
}

function gitMiss(skipped: SnapshotSkip): { failed: true; skipped: SnapshotSkip } {
  return { failed: true, skipped };
}

/** Working tree patch plus untracked blobs. `failed` when git is missing or the tree is over the cap. */
export function captureGit(
  root: string,
  sessionId: string,
  ruleId: string | undefined,
  at: Date,
  settings: BlackBoxSettings,
  expired?: () => boolean,
): { item?: TrashItem; failed: boolean; timedOut?: boolean; skipped?: SnapshotSkip } {
  if (expired?.()) return { failed: true, timedOut: true };
  const inside = git(root, ['rev-parse', '--is-inside-work-tree']);
  if (inside.missing || !inside.ok) return gitMiss('git-unavailable');
  let diff = git(root, ['diff', 'HEAD', '--binary']);
  if (diff.missing) return gitMiss('git-unavailable');
  if (!diff.ok) diff = git(root, ['diff', '--binary']);
  if (diff.missing) return gitMiss('git-unavailable');
  if (diff.bytes.length > settings.snapshotMaxFileBytes) return gitMiss('too-large');
  if (diff.bytes.length > settings.snapshotMaxDirBytes) return gitMiss('size-limit');
  const names = git(root, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (names.missing) return gitMiss('git-unavailable');
  const rels = names.ok ? names.text.split('\0').filter((item) => item.length > 0) : [];
  if (rels.length > settings.snapshotMaxDirFiles) return gitMiss('too-many-files');
  const untracked: TrashFile[] = [];
  let bytes = diff.bytes.length;
  for (const rel of rels) {
    if (expired?.()) return { failed: true, timedOut: true };
    if (rel.split(/[/\\]/).includes('.blackbox')) continue;
    try {
      const file = listed(root, rel, settings.snapshotMaxFileBytes);
      if (!file.skipped) bytes += file.size;
      if (bytes > settings.snapshotMaxDirBytes) return gitMiss('size-limit');
      untracked.push(file);
    } catch {
      return gitMiss('too-large');
    }
  }
  if (expired?.()) return { failed: true, timedOut: true };
  const blob = putBlob(root, diff.bytes);
  const id = freshId(root);
  const item: TrashItem = {
    id,
    ts: at.toISOString(),
    kind: 'git-patch',
    originalPath: root,
    sha256: blob.sha256,
    size: blob.size + untracked.reduce((sum, file) => sum + (file.skipped ? 0 : file.size), 0),
    sessionId,
    ...(ruleId ? { ruleId } : {}),
    patchSha: blob.sha256,
    ...(untracked.length > 0 ? { untracked } : {}),
  };
  writeFileSync(path.join(ensureTrash(root), 'patches', `${id}.patch`), diff.bytes, { mode: 0o600 });
  appendTrash(root, [item]);
  return { item, failed: false };
}

export function applyGit(root: string, item: TrashItem, force: boolean): string | undefined {
  const patch = item.patchSha ? readBlob(root, item.patchSha) : undefined;
  if (!patch) return 'the saved patch is missing';
  const file = path.join(trashDir(root), 'patches', `${item.id}.patch`);
  const check = spawnSync('git', ['apply', '--check', file], { cwd: root, windowsHide: true, encoding: 'utf8' });
  if (check.status !== 0 && !force) return 'the patch does not apply. Pass --force to try anyway.';
  const args = force ? ['apply', '--reject', file] : ['apply', file];
  const applied = spawnSync('git', args, { cwd: root, windowsHide: true, encoding: 'utf8' });
  if (applied.status !== 0) return 'git could not apply the saved patch';
  return undefined;
}
