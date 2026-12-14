import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { planClaudeSettings } from '../../src/agents/claude-install.js';
import { runInit } from '../../src/commands/init.js';
import { runStatus } from '../../src/commands/status.js';
import { writeFingerprints } from '../../src/core/fingerprint.js';
import type { Io } from '../../src/io.js';
import type { ParsedArgs } from '../../src/args.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-ver-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

function ioFor(root: string): { io: Io; out(): { stdout: string; stderr: string } } {
  let stdout = '';
  let stderr = '';
  return {
    io: {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write(chunk: string) { stderr += chunk; } },
      env: {},
      cwd: root,
      isTTY: false,
      columns: 80,
    },
    out: () => ({ stdout, stderr }),
  };
}

function initArgs(force = false): ParsedArgs {
  return { ok: true, command: ['init'], flags: { claude: true, yes: true, ...(force ? { force: true } : {}) }, positionals: [] };
}

const oldRun = async () => ({ stdout: '2.1.123\n', stderr: '' });
const missingRun = async () => {
  const error = new Error('missing') as NodeJS.ErrnoException;
  error.code = 'ENOENT';
  throw error;
};

describe('Claude Code version', () => {
  it('refuses a too-old Claude Code unless --force, and notes a missing binary', async () => {
    const root = project();
    const file = path.join(root, '.claude', 'settings.json');
    const refused = ioFor(root);
    expect(await runInit(initArgs(), refused.io, { platform: 'linux', run: oldRun })).toBe(1);
    expect(refused.out().stderr).toContain('older than 2.1.139');
    expect(refused.out().stderr).toContain("Seatbelt's hooks");
    expect(existsSync(file)).toBe(false);

    const forced = ioFor(root);
    expect(await runInit(initArgs(true), forced.io, { platform: 'linux', run: oldRun })).toBe(0);
    expect(forced.out().stderr).toContain('older than 2.1.139');
    expect(existsSync(file)).toBe(true);

    const bare = project();
    const noted = ioFor(bare);
    expect(await runInit(initArgs(), noted.io, { platform: 'linux', run: missingRun })).toBe(0);
    expect(noted.out().stdout).toContain('Seatbelt needs Claude Code 2.1.139 or later.');
    expect(existsSync(path.join(bare, '.claude', 'settings.json'))).toBe(true);
  });

  it('reports incomplete hooks, no install, and the Seatbelt version line', async () => {
    const root = project();
    const plan = planClaudeSettings('', {
      nodePath: 'node',
      cliPath: 'C:/src/peritumai-agent-blackbox/dist/cli.js',
      seatbeltCli: 'seatbelt.js',
      strict: false,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const settings = JSON.parse(plan.after) as { hooks: Record<string, unknown> };
    delete settings.hooks.PreToolUse;
    const file = path.join(root, '.claude', 'settings.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(settings));
    const broken = ioFor(root);
    expect(await runStatus(broken.io, { platform: 'linux', run: async () => ({ stdout: '2.1.346', stderr: '' }) })).toBe(1);
    expect(broken.out().stdout).toContain('hooks: incomplete (missing: PreToolUse)');
    expect(broken.out().stdout).toContain('claude code: 2.1.346 (ok)');

    const empty = project();
    writeFingerprints(empty, [{ file: path.join(empty, '.claude', 'settings.json'), sha256: 'ab'.repeat(32) }]);
    const none = ioFor(empty);
    expect(await runStatus(none.io, { platform: 'linux', run: missingRun })).toBe(0);
    expect(none.out().stdout).toContain('hooks: not installed');
    expect(none.out().stdout).toContain('fingerprint: n/a');
    expect(none.out().stdout).toContain('claude code: not found');
    expect(readFileSync(path.join(empty, '.blackbox', 'config.json'), 'utf8')).toContain('installedHooks');
  });
});
