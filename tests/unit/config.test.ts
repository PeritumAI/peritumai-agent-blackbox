import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import bundled from '../../content/blackbox-defaults.json' with { type: 'json' };
import { loadConfig } from '../../src/core/config.js';
import fixtures from '../fixtures/paths.json' with { type: 'json' };

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function scratch(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'blackbox-config-'));
  made.push(dir);
  return dir;
}

describe('loadConfig', () => {
  it('starts from the bundled defaults when no files exist', () => {
    const root = scratch();
    const loaded = loadConfig({ projectRoot: root, userConfigFile: path.join(root, 'missing.json') });
    expect(loaded.warnings).toEqual([]);
    expect(loaded.settings).toEqual(bundled.defaults);
  });

  it('lets the user file override defaults and the project file override the user', () => {
    const root = scratch();
    const user = path.join(root, 'user.json');
    const projectDir = path.join(root, '.blackbox');
    mkdirSync(projectDir);
    writeFileSync(user, JSON.stringify({ trashRetentionDays: 2, maxInputChars: 10 }));
    writeFileSync(
      path.join(projectDir, 'config.json'),
      JSON.stringify({
        trashRetentionDays: 4,
        watched: fixtures.windows,
        also: fixtures.posix,
      }),
    );
    const loaded = loadConfig({ projectRoot: root, userConfigFile: user });
    expect(loaded.warnings).toEqual([]);
    expect(loaded.settings.trashRetentionDays).toBe(4);
    expect(loaded.settings.maxInputChars).toBe(10);
    expect(loaded.settings.maxOutputChars).toBe(bundled.defaults.maxOutputChars);
  });

  it('caps the snapshot budget at 7 seconds', () => {
    const root = scratch();
    const user = path.join(root, 'user.json');
    writeFileSync(user, JSON.stringify({ snapshotBudgetMs: 20000 }));
    const loaded = loadConfig({ projectRoot: root, userConfigFile: user });
    expect(loaded.settings.snapshotBudgetMs).toBe(7000);
    expect(bundled.defaults.snapshotBudgetMs).toBe(4000);
  });

  it('reads a defaults wrapper and skips a field that is not a number', () => {
    const root = scratch();
    const user = path.join(root, 'user.json');
    writeFileSync(user, JSON.stringify({ defaults: { lockWaitMs: 50, staleLockMs: 'soon' } }));
    const loaded = loadConfig({ projectRoot: root, userConfigFile: user });
    expect(loaded.settings.lockWaitMs).toBe(50);
    expect(loaded.settings.staleLockMs).toBe(bundled.defaults.staleLockMs);
    expect(loaded.warnings.some((line) => line.includes('staleLockMs'))).toBe(true);
  });

  it('reads the default user config location when no file is passed', () => {
    const root = scratch();
    const saved: Record<string, string | undefined> = {};
    const set = (key: string, value: string): void => {
      saved[key] = process.env[key];
      process.env[key] = value;
    };
    let file: string;
    if (process.platform === 'win32') {
      const base = path.join(root, 'Roaming');
      set('APPDATA', base);
      file = path.win32.join(base, 'peritumai-blackbox', 'config.json');
    } else {
      set('HOME', root);
      set('USERPROFILE', root);
      file = path.posix.join(root, '.config', 'peritumai-blackbox', 'config.json');
    }
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ trashRetentionDays: 11, watched: fixtures.windows, also: fixtures.posix }));
      const loaded = loadConfig({ projectRoot: path.join(root, 'project') });
      expect(loaded.warnings).toEqual([]);
      expect(loaded.settings.trashRetentionDays).toBe(11);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('skips a file that is not JSON', () => {
    const root = scratch();
    const user = path.join(root, 'user.json');
    writeFileSync(user, '{');
    const loaded = loadConfig({ projectRoot: root, userConfigFile: user });
    expect(loaded.settings).toEqual(bundled.defaults);
    expect(loaded.warnings.some((line) => line.includes('not JSON'))).toBe(true);
  });
});
