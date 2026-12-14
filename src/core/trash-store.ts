import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson } from './canonical.js';
import { trashDir } from './paths.js';

export type TrashKind = 'file' | 'dir-manifest' | 'git-patch' | 'reverse-edit';

/** Why a whole snapshot was not copied. A file inside a folder uses only `too-large`. */
export type SnapshotSkip = 'too-large' | 'too-many-files' | 'size-limit' | 'time-budget' | 'git-unavailable';

export interface TrashFile {
  path: string;
  sha256?: string;
  size: number;
  link?: string;
  skipped?: 'too-large';
}

export interface TrashItem {
  id: string;
  ts: string;
  kind: TrashKind;
  originalPath: string;
  sha256?: string;
  /** Hash of the file after an edit. Restore refuses when the file no longer matches, unless `--force`. */
  afterSha?: string;
  size: number;
  sessionId: string;
  ruleId?: string;
  skipped?: SnapshotSkip;
  files?: TrashFile[];
  patchSha?: string;
  untracked?: TrashFile[];
}

function tighten(target: string, mode: number): void {
  if (process.platform === 'win32') return;
  try {
    chmodSync(target, mode);
  } catch {
    // POSIX modes are best-effort.
  }
}

export function ensureTrash(root: string): string {
  const dir = trashDir(root);
  for (const folder of [dir, path.join(dir, 'blobs'), path.join(dir, 'patches')]) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    tighten(folder, 0o700);
  }
  return dir;
}

export function trashIndex(root: string): string {
  return path.join(trashDir(root), 'index.jsonl');
}

export function readTrash(root: string): TrashItem[] {
  let text = '';
  try {
    text = readFileSync(trashIndex(root), 'utf8');
  } catch {
    return [];
  }
  const items: TrashItem[] = [];
  for (const line of text.split('\n')) {
    if (line.length === 0) continue;
    try {
      const parsed = JSON.parse(line) as TrashItem;
      if (typeof parsed.id === 'string') items.push(parsed);
    } catch {
      // A torn last line is ignored. The next snapshot appends after it.
    }
  }
  return items;
}

export function appendTrash(root: string, items: TrashItem[]): void {
  if (items.length === 0) return;
  const file = path.join(ensureTrash(root), 'index.jsonl');
  appendFileSync(file, `${items.map((item) => canonicalJson(item)).join('\n')}\n`, { mode: 0o600 });
  tighten(file, 0o600);
}

export function writeTrash(root: string, items: TrashItem[]): void {
  const file = path.join(ensureTrash(root), 'index.jsonl');
  const body = items.map((item) => canonicalJson(item)).join('\n');
  writeFileSync(file, body.length > 0 ? `${body}\n` : '', { mode: 0o600 });
  tighten(file, 0o600);
}

export function freshId(root: string): string {
  const taken = new Set(readTrash(root).map((item) => item.id));
  let id = '';
  do {
    id = `t_${randomBytes(4).toString('hex')}`;
  } while (taken.has(id));
  return id;
}

export function putBlob(root: string, bytes: Buffer): { sha256: string; size: number } {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const dest = path.join(ensureTrash(root), 'blobs', sha256);
  if (!existsSync(dest)) {
    writeFileSync(dest, bytes, { mode: 0o600 });
    tighten(dest, 0o600);
  }
  return { sha256, size: bytes.length };
}

export function readBlob(root: string, sha256: string): Buffer | undefined {
  try {
    return readFileSync(path.join(trashDir(root), 'blobs', sha256));
  } catch {
    return undefined;
  }
}

export function blobFile(root: string, sha256: string): string {
  return path.join(trashDir(root), 'blobs', sha256);
}
