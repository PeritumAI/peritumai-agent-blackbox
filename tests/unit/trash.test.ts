import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { snapshotTargets } from '../../src/core/trash.js';
import { maybePurge, purgeTrash, restoreTrash } from '../../src/core/trash-maintain.js';
import { readTrash } from '../../src/core/trash-store.js';
import { useClock, resetClock } from '../../src/core/clock.js';

const made: string[] = [];
const SECRET = 'OUTSIDE-BODY-DO-NOT-COPY';

afterEach(() => {
  resetClock();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-trash-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

describe('trash', () => {
  it('copies a file, refuses to overwrite, and restores with --force or --to', () => {
    const root = project();
    const file = path.join(root, 'sub dir', 'ünicode.txt');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, 'keep me');
    const slash = file.replaceAll('\\', '/');
    const saved = snapshotTargets(root, [{ path: slash, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    expect(saved[0]?.failed).toBe(false);
    expect(readTrash(root)[0]?.originalPath).toBe(slash);
    rmSync(file);
    const id = saved[0]?.id ?? '';
    expect(restoreTrash(root, id, { force: false, at: new Date() }).ok).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('keep me');
    writeFileSync(file, 'newer');
    const blocked = restoreTrash(root, id, { force: false, at: new Date() });
    expect(blocked.ok).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe('newer');
    expect(restoreTrash(root, id, { force: true, at: new Date() }).ok).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('keep me');
    const elsewhere = path.join(root, 'elsewhere');
    expect(restoreTrash(root, id, { to: elsewhere, force: false, at: new Date() }).ok).toBe(true);
    expect(readFileSync(path.join(elsewhere, 'sub dir', 'ünicode.txt'), 'utf8')).toBe('keep me');
    const again = snapshotTargets(root, [{ path: file, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    const blobs = readdirSync(path.join(root, '.blackbox', 'trash', 'blobs'));
    expect(blobs).toHaveLength(1);
    expect(again[0]?.sha256).toBe(saved[0]?.sha256);
  });

  it('skips a 60 MB file and does not follow a symlink outside the project', () => {
    const root = project();
    const big = path.join(root, 'big.bin');
    writeFileSync(big, '');
    truncateSync(big, 60 * 1024 * 1024 + 1);
    const skipped = snapshotTargets(root, [{ path: big, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    expect(skipped[0]).toMatchObject({ id: '', skipped: 'too-large', failed: true });
    expect(readTrash(root)).toEqual([]);

    const outside = mkdtempSync(path.join(tmpdir(), 'blackbox-outside-'));
    made.push(outside);
    writeFileSync(path.join(outside, 'secret.txt'), SECRET);
    const dir = path.join(root, 'nested');
    mkdirSync(dir);
    const link = path.join(dir, 'linked');
    if (process.platform === 'win32') symlinkSync(outside, link, 'junction');
    else symlinkSync(outside, link);
    const saved = snapshotTargets(root, [{ path: dir, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    expect(saved[0]?.failed).toBe(false);
    const item = readTrash(root).find((row) => row.kind === 'dir-manifest');
    expect(item?.files?.[0]?.link).toBe(readlinkSync(link));
    const blobText = readdirSync(path.join(root, '.blackbox', 'trash', 'blobs'))
      .map((name) => readFileSync(path.join(root, '.blackbox', 'trash', 'blobs', name), 'utf8'))
      .join('\n');
    expect(blobText).not.toContain(SECRET);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
  });

  it('keeps a folder snapshot when one file inside is over the file cap', () => {
    const root = project();
    mkdirSync(path.join(root, '.blackbox'));
    writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify({ snapshotMaxFileBytes: 4 }));
    const dir = path.join(root, 'src');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'small.txt'), 'ok');
    writeFileSync(path.join(dir, 'big.txt'), 'too-big');
    const saved = snapshotTargets(root, [{ path: dir, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    expect(saved[0]?.failed).toBe(false);
    expect(saved[0]?.id.length).toBeGreaterThan(0);
    const item = readTrash(root)[0];
    const skipped = item?.files?.find((file) => file.path.endsWith('big.txt'));
    const kept = item?.files?.find((file) => file.path.endsWith('small.txt'));
    expect(skipped?.skipped).toBe('too-large');
    expect(kept?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('purges old items and waits an hour before the next opportunistic purge', () => {
    const root = project();
    const file = path.join(root, 'note.txt');
    writeFileSync(file, 'x');
    snapshotTargets(root, [{ path: file, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date('2026-01-01T00:00:00.000Z'));
    const fresh = path.join(root, 'fresh.txt');
    writeFileSync(fresh, 'y');
    snapshotTargets(root, [{ path: fresh, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    const removed = purgeTrash(root, new Date(), 7 * 86_400_000, 1024 * 1024 * 1024);
    expect(removed).toBe(1);
    expect(readTrash(root).map((item) => item.originalPath)).toEqual([fresh]);
    writeFileSync(file, 'x');
    snapshotTargets(root, [{ path: file, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date('2026-01-02T00:00:00.000Z'));
    useClock(() => new Date('2026-12-14T00:00:00.000Z'));
    maybePurge(root, new Date('2026-12-14T00:00:00.000Z'));
    expect(readTrash(root).some((item) => item.originalPath === file)).toBe(false);
    writeFileSync(file, 'x');
    snapshotTargets(root, [{ path: file, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date('2026-01-03T00:00:00.000Z'));
    maybePurge(root, new Date('2026-12-14T00:10:00.000Z'));
    expect(readTrash(root).some((item) => item.originalPath === file)).toBe(true);
  });

  it('drops a blob that no index entry names', () => {
    const root = project();
    const file = path.join(root, 'note.txt');
    writeFileSync(file, 'kept');
    snapshotTargets(root, [{ path: file, kind: 'path', ruleId: 'SB-RM-INSIDE' }], 's', new Date());
    const blobs = path.join(root, '.blackbox', 'trash', 'blobs');
    const orphan = path.join(blobs, 'orphan');
    writeFileSync(orphan, 'loose');
    const live = readdirSync(blobs).filter((name) => name !== 'orphan');
    expect(purgeTrash(root, new Date(), 100 * 86_400_000, 1024 * 1024 * 1024)).toBe(0);
    expect(existsSync(orphan)).toBe(false);
    expect(readdirSync(blobs)).toEqual(live);
  });

  it('restores a git patch when an untracked file is still identical', () => {
    const root = gitProject();
    const tracked = path.join(root, 'tracked.txt');
    const extra = path.join(root, 'extra.txt');
    writeFileSync(tracked, 'base\n');
    git(root, ['add', 'tracked.txt']);
    git(root, ['commit', '-m', 'base']);
    writeFileSync(tracked, 'changed\n');
    writeFileSync(extra, 'extra\n');
    const saved = snapshotTargets(root, [{ path: root, kind: 'git-patch', ruleId: 'SB-GIT-REWRITE' }], 's', new Date());
    expect(saved[0]?.failed).toBe(false);
    git(root, ['reset', '--hard']);
    expect(readFileSync(tracked, 'utf8')).toBe('base\n');
    expect(readFileSync(extra, 'utf8')).toBe('extra\n');
    const restored = restoreTrash(root, saved[0]?.id ?? '', { force: false, at: new Date() });
    expect(restored.ok).toBe(true);
    expect(readFileSync(tracked, 'utf8')).toBe('changed\n');
    expect(readFileSync(extra, 'utf8')).toBe('extra\n');
  });

  it('refuses a git restore when an untracked file changed', () => {
    const root = gitProject();
    const tracked = path.join(root, 'tracked.txt');
    const extra = path.join(root, 'extra.txt');
    writeFileSync(tracked, 'base\n');
    git(root, ['add', 'tracked.txt']);
    git(root, ['commit', '-m', 'base']);
    writeFileSync(tracked, 'changed\n');
    writeFileSync(extra, 'extra\n');
    const saved = snapshotTargets(root, [{ path: root, kind: 'git-patch', ruleId: 'SB-GIT-REWRITE' }], 's', new Date());
    git(root, ['reset', '--hard']);
    writeFileSync(extra, 'other\n');
    const blocked = restoreTrash(root, saved[0]?.id ?? '', { force: false, at: new Date() });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain('--force');
    expect(readFileSync(tracked, 'utf8')).toBe('base\n');
  });
});

function gitProject(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-git-'));
  made.push(root);
  git(root, ['init', '-b', 'main']);
  git(root, ['config', 'user.email', 'dev@example.com']);
  git(root, ['config', 'user.name', 'Dev']);
  git(root, ['config', 'core.autocrlf', 'false']);
  return root;
}

function git(root: string, args: string[]): void {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  expect(result.status, result.stderr).toBe(0);
}
