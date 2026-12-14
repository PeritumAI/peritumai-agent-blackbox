import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { agents } from '@peritumai/seatbelt';
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/agents/act.js';
import { readTrash } from '../../src/core/trash-store.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('git snapshot caps', () => {
  it('asks when a git patch is over the file cap and writes no trash row', () => {
    const root = gitProject({ snapshotMaxFileBytes: 20 });
    const tracked = path.join(root, 'tracked.txt');
    writeFileSync(tracked, 'base\n');
    git(root, ['add', 'tracked.txt']);
    git(root, ['commit', '-m', 'base']);
    writeFileSync(tracked, 'base and a longer line that will not fit in the patch cap\n');
    const acted = reset(root);
    const text = [acted.stdout, ...acted.drafts.map((draft) => draft.reason ?? '')].join('\n');
    expect(acted.stdout).toContain('"permissionDecision":"ask"');
    expect(text).toContain('could not save');
    expect(text).not.toContain('Black Box saved');
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const input = missed?.input as { skipped?: string; failed?: boolean } | undefined;
    expect(input).toMatchObject({ skipped: 'too-large', failed: true });
    expect(missed?.reason).toContain('too large');
    expect(missed?.reason).toContain('Nothing was copied');
    expect(readTrash(root)).toEqual([]);
  });

  it('labels a git patch over the file-count cap NOT SAVED', () => {
    const root = gitProject({ snapshotMaxDirFiles: 0 });
    writeFileSync(path.join(root, 'tracked.txt'), 'base\n');
    git(root, ['add', 'tracked.txt']);
    git(root, ['commit', '-m', 'base']);
    writeFileSync(path.join(root, 'extra.bin'), 'extra\n');
    const acted = reset(root);
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const input = missed?.input as { skipped?: string; failed?: boolean } | undefined;
    expect(input).toMatchObject({ skipped: 'too-many-files', failed: true });
    expect(missed?.reason).toBe(
      `Black Box could not save ${root} to the trash: too many files. Nothing was copied.`,
    );
    expect(acted.stdout).toContain('could not save');
    expect(acted.stdout).not.toContain('Black Box saved');
    expect(readTrash(root)).toEqual([]);
  });
});

function gitProject(settings: { snapshotMaxFileBytes?: number; snapshotMaxDirFiles?: number }): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-gitcap-'));
  made.push(root);
  git(root, ['init', '-b', 'main']);
  git(root, ['config', 'user.email', 'dev@example.com']);
  git(root, ['config', 'user.name', 'Dev']);
  git(root, ['config', 'core.autocrlf', 'false']);
  mkdirSync(path.join(root, '.blackbox'));
  writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify(settings));
  return root;
}

function reset(root: string): ReturnType<typeof act> {
  const event = agents.claude.parse(
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      session_id: 's',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command: 'git reset --hard' },
    }),
    {},
  );
  if (!event) throw new Error('expected a Claude event');
  return act('claude', event, root, new Date('2026-12-14T13:24:59.000Z'));
}

function git(root: string, args: string[]): void {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  expect(result.status, result.stderr).toBe(0);
}
