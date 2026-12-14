import { lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, type BlackBoxSettings } from './config.js';
import { errorCode } from './files.js';
import { captureGit } from './trash-git.js';
import { appendTrash, freshId, putBlob, type TrashFile, type TrashItem } from './trash-store.js';

export type { TrashItem, TrashFile };

export interface Saved {
  id: string;
  path: string;
  sha256?: string;
  skipped?: 'too-large';
  failed: boolean;
}

type Look = 'missing' | 'link' | 'dir' | 'file' | 'other';

function look(target: string): Look {
  try {
    const st = lstatSync(target);
    if (st.isSymbolicLink()) return 'link';
    if (st.isDirectory()) return 'dir';
    if (st.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return 'missing';
    return 'other';
  }
}

function itemBase(id: string, at: Date, kind: TrashItem['kind'], originalPath: string, sessionId: string, ruleId: string | undefined, size: number): TrashItem {
  return {
    id,
    ts: at.toISOString(),
    kind,
    originalPath,
    size,
    sessionId,
    ...(ruleId ? { ruleId } : {}),
  };
}

function saveFile(root: string, target: string, sessionId: string, ruleId: string | undefined, at: Date, maxFile: number): Saved {
  const st = lstatSync(target);
  const id = freshId(root);
  if (st.isSymbolicLink()) {
    const link = readlinkSync(target);
    const row = itemBase(id, at, 'file', target, sessionId, ruleId, Buffer.byteLength(link));
    row.files = [{ path: target, size: row.size, link }];
    appendTrash(root, [row]);
    return { id, path: target, failed: false };
  }
  if (st.size > maxFile) {
    const row = itemBase(id, at, 'file', target, sessionId, ruleId, st.size);
    row.skipped = 'too-large';
    appendTrash(root, [row]);
    return { id, path: target, skipped: 'too-large', failed: false };
  }
  const blob = putBlob(root, readFileSync(target));
  const row = itemBase(id, at, 'file', target, sessionId, ruleId, blob.size);
  row.sha256 = blob.sha256;
  appendTrash(root, [row]);
  return { id, path: target, sha256: blob.sha256, failed: false };
}

function walk(dir: string, maxFile: number, maxFiles: number, maxBytes: number): { files: TrashFile[]; bytes: number; over: boolean } {
  const files: TrashFile[] = [];
  const stack = [dir];
  let bytes = 0;
  while (stack.length > 0) {
    const current = stack.pop() ?? dir;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return { files, bytes, over: true };
    }
    for (const entry of entries) {
      if (entry.name === '.blackbox') continue;
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        try {
          const link = readlinkSync(full);
          files.push({ path: full, size: Buffer.byteLength(link), link });
        } catch {
          return { files, bytes, over: true };
        }
      } else if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        const size = lstatSync(full).size;
        if (size > maxFile) files.push({ path: full, size, skipped: 'too-large' });
        else {
          bytes += size;
          files.push({ path: full, size });
        }
      }
      if (files.length > maxFiles || bytes > maxBytes) return { files, bytes, over: true };
    }
  }
  return { files, bytes, over: false };
}

function saveDir(root: string, target: string, sessionId: string, ruleId: string | undefined, at: Date, settings: BlackBoxSettings): Saved {
  const listed = walk(target, settings.snapshotMaxFileBytes, settings.snapshotMaxDirFiles, settings.snapshotMaxDirBytes);
  const id = freshId(root);
  if (listed.over) {
    const row = itemBase(id, at, 'dir-manifest', target, sessionId, ruleId, listed.bytes);
    row.skipped = 'too-large';
    appendTrash(root, [row]);
    return { id, path: target, skipped: 'too-large', failed: true };
  }
  const files: TrashFile[] = [];
  for (const file of listed.files) {
    if (file.link || file.skipped) {
      files.push(file);
      continue;
    }
    const blob = putBlob(root, readFileSync(file.path));
    files.push({ path: file.path, sha256: blob.sha256, size: blob.size });
  }
  const row = itemBase(id, at, 'dir-manifest', target, sessionId, ruleId, files.reduce((sum, file) => sum + (file.skipped ? 0 : file.size), 0));
  row.files = files;
  appendTrash(root, [row]);
  return { id, path: target, failed: false };
}

export function snapshotTargets(
  root: string,
  targets: { path: string; kind: 'path' | 'git-patch'; ruleId: string }[],
  sessionId: string,
  at: Date,
): Saved[] {
  const settings = loadConfig({ projectRoot: root }).settings;
  const saved: Saved[] = [];
  for (const target of targets) {
    if (target.kind === 'git-patch') {
      const git = captureGit(root, sessionId, target.ruleId, at, settings);
      saved.push(git.item ? { id: git.item.id, path: root, sha256: git.item.sha256, failed: git.failed } : { id: '', path: root, failed: true });
      continue;
    }
    if (target.path.length === 0) continue;
    const kind = look(target.path);
    if (kind === 'missing') continue;
    if (kind === 'dir') saved.push(saveDir(root, target.path, sessionId, target.ruleId, at, settings));
    else if (kind === 'file' || kind === 'link') saved.push(saveFile(root, target.path, sessionId, target.ruleId, at, settings.snapshotMaxFileBytes));
    else saved.push({ id: '', path: target.path, failed: true });
  }
  return saved;
}
