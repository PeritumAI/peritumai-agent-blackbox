import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  blackboxDir,
  configPath,
  headPath,
  lockPath,
  logDir,
  pendingDir,
  projectRoot,
  reportsDir,
  tempDir,
  trashDir,
  userConfigDir,
  userConfigPath,
} from '../../src/core/paths.js';
import fixtures from '../fixtures/paths.json' with { type: 'json' };

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function scratch(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'blackbox-paths-'));
  made.push(dir);
  return dir;
}

describe('projectRoot', () => {
  it('uses a .git directory and does not start git', () => {
    const root = scratch();
    mkdirSync(path.join(root, '.git'));
    const nested = path.join(root, 'src', 'deep');
    mkdirSync(nested, { recursive: true });
    expect(projectRoot(nested)).toBe(root);
  });

  it('accepts a .git file that points at a worktree, posix or Windows', () => {
    for (const gitdir of [fixtures.gitdirPosix, fixtures.gitdirWindows]) {
      const root = scratch();
      writeFileSync(path.join(root, '.git'), `${gitdir}\n`);
      const nested = path.join(root, 'pkg');
      mkdirSync(nested);
      expect(projectRoot(nested)).toBe(root);
    }
  });

  it('returns the directory itself when nothing above it is a repository', () => {
    const dir = scratch();
    expect(projectRoot(dir)).toBe(dir);
  });

  it('does not launch git from paths.ts', () => {
    const source = readFileSync(new URL('../../src/core/paths.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/child_process|rev-parse|\bgit\b/);
  });
});

describe('blackbox paths', () => {
  it('joins with the path style of the root', () => {
    expect(blackboxDir(fixtures.windows)).toBe(path.win32.join(fixtures.windows, '.blackbox'));
    expect(blackboxDir(fixtures.posix)).toBe(path.posix.join(fixtures.posix, '.blackbox'));
    expect(configPath(fixtures.windows)).toBe(path.win32.join(fixtures.windows, '.blackbox', 'config.json'));
    expect(logDir(fixtures.posix)).toBe(path.posix.join(fixtures.posix, '.blackbox', 'log'));
    expect(headPath(fixtures.windows)).toBe(path.win32.join(fixtures.windows, '.blackbox', 'log', 'HEAD'));
    expect(trashDir(fixtures.posix)).toBe(path.posix.join(fixtures.posix, '.blackbox', 'trash'));
    expect(pendingDir(fixtures.windows)).toBe(path.win32.join(fixtures.windows, '.blackbox', 'pending'));
    expect(reportsDir(fixtures.posix)).toBe(path.posix.join(fixtures.posix, '.blackbox', 'reports'));
    expect(lockPath(fixtures.windows)).toBe(path.win32.join(fixtures.windows, '.blackbox', 'lock'));
  });

  it('points at the OS temp dir', () => {
    expect(tempDir()).toBe(tmpdir());
  });
});

describe('userConfigDir', () => {
  it('uses APPDATA on Windows and ~/.config elsewhere', () => {
    expect(
      userConfigDir({
        platform: 'win32',
        env: { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' },
        home: 'C:\\Users\\me',
      }),
    ).toBe(path.win32.join('C:\\Users\\me\\AppData\\Roaming', 'peritumai-blackbox'));
    expect(userConfigDir({ platform: 'linux', env: {}, home: '/home/me' })).toBe(
      '/home/me/.config/peritumai-blackbox',
    );
    expect(userConfigPath('/home/me/.config/peritumai-blackbox')).toBe(
      '/home/me/.config/peritumai-blackbox/config.json',
    );
    expect(userConfigPath('C:\\Users\\me\\AppData\\Roaming\\peritumai-blackbox')).toBe(
      path.win32.join('C:\\Users\\me\\AppData\\Roaming\\peritumai-blackbox', 'config.json'),
    );
  });
});
