import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import commands from '../fixtures/commands.json' with { type: 'json' };
import { blackboxCli, runNode, seatbeltCli } from '../helpers/run.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Windows uses a directory junction. Other platforms use a file symlink, as npm does. */
function runLinked(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  if (process.platform === 'win32') {
    const link = path.join(cwd, 'dist-link');
    symlinkSync(path.dirname(blackboxCli), link, 'junction');
    try {
      return runNode(path.join(link, 'cli.js'), args, cwd, env);
    } finally {
      rmdirSync(link);
    }
  }
  const link = path.join(cwd, 'blackbox');
  symlinkSync(blackboxCli, link);
  try {
    return runNode(link, args, cwd, env);
  } finally {
    rmSync(link, { force: true });
  }
}

function workspace(): { cwd: string; env: NodeJS.ProcessEnv } {
  const dir = mkdtempSync(path.join(tmpdir(), 'blackbox-cli-'));
  made.push(dir);
  const home = path.join(dir, 'home');
  const cwd = path.join(dir, 'project');
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  return {
    cwd,
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      APPDATA: path.join(home, 'AppData', 'Roaming'),
      NO_COLOR: '1',
      FORCE_COLOR: '1',
      CLAUDE_PROJECT_DIR: '',
    },
  };
}

describe('dist/cli.js', () => {
  it('prints help and version', () => {
    const { cwd, env } = workspace();
    const help = runNode(blackboxCli, ['--help'], cwd, env);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('Usage: blackbox');
    expect(help.stdout).not.toMatch(/\u001b\[/);
    const version = runNode(blackboxCli, ['--version'], cwd, env);
    expect(version.stdout).toBe('1.0.0\n');
  });

  it('prints the same rules list and rules test text as Seatbelt', () => {
    expect(existsSync(seatbeltCli)).toBe(true);
    const { cwd, env } = workspace();
    const cases = [
      ['rules', 'list'],
      ['rules', 'list', '--json'],
      ['rules', 'test', commands.posix],
      ['rules', 'test', commands.windows],
      ['rules', 'test', commands.posix, '--json'],
    ];
    for (const args of cases) {
      const ours = runNode(blackboxCli, args, cwd, env);
      const theirs = runNode(seatbeltCli, args, cwd, env);
      expect(ours.status, args.join(' ')).toBe(0);
      expect(theirs.status, args.join(' ')).toBe(0);
      expect(ours.stdout, args.join(' ')).toBe(theirs.stdout);
      expect(ours.stdout).not.toMatch(/\u001b\[/);
    }
    const listed = runNode(blackboxCli, ['rules', 'list', '--json'], cwd, env);
    const rows = JSON.parse(listed.stdout) as unknown[];
    expect(rows).toHaveLength(29);
  }, 20_000);

  it('does not install hooks into the temp project', () => {
    const { cwd, env } = workspace();
    const hook = runNode(blackboxCli, ['hook', 'claude'], cwd, env, '');
    expect(hook.status).toBe(0);
    expect(hook.stdout).toBe('');
    expect(existsSync(path.join(cwd, '.claude'))).toBe(false);
    expect(existsSync(path.join(cwd, '.cursor'))).toBe(false);
    expect(existsSync(path.join(cwd, '.blackbox'))).toBe(false);
  });

  it('prints the version when the built cli is started through a link', () => {
    const { cwd, env } = workspace();
    const result = runLinked(['--version'], cwd, env);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe('1.0.0');
    expect(result.stderr).toBe('');
  });

  it('dry-runs PowerShell as a shell command and leaves out the Seatbelt-only snapshot note', () => {
    const { cwd, env } = workspace();
    const command = 'Remove-Item -Recurse -Force C:\\Users\\Dell\\Documents';
    const ours = runNode(blackboxCli, ['rules', 'test', command, '--tool', 'PowerShell'], cwd, env);
    const theirs = runNode(seatbeltCli, ['rules', 'test', command, '--tool', 'PowerShell'], cwd, env);
    expect(ours.status).toBe(0);
    expect(theirs.status).toBe(0);
    expect(ours.stdout).toBe(theirs.stdout);
    expect(ours.stdout).toContain('BLOCKED');
    expect(ours.stdout).not.toContain('no matching rule');

    const snap = runNode(blackboxCli, ['rules', 'test', 'rm -rf src'], cwd, env);
    const seatbeltSnap = runNode(seatbeltCli, ['rules', 'test', 'rm -rf src'], cwd, env);
    expect(snap.status).toBe(0);
    expect(snap.stdout).toContain('SB-RM-INSIDE');
    expect(snap.stdout).not.toContain('Seatbelt alone allows this');
    expect(seatbeltSnap.stdout).toContain('Seatbelt alone allows this');
  });

  it('starts with a shebang', () => {
    const text = readFileSync(blackboxCli, 'utf8');
    expect(text.startsWith('#!/usr/bin/env node\n')).toBe(true);
  });
});
