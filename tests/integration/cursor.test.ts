import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CURSOR_HOOKS } from '../../src/agents/cursor-install.js';
import { readTrash } from '../../src/core/trash-store.js';
import { readEvents } from '../../src/core/verify.js';
import { blackboxCli, runNode } from '../helpers/run.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): { root: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-cursor-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return {
    root,
    env: {
      ...process.env,
      HOME: root,
      USERPROFILE: root,
      APPDATA: path.join(root, 'AppData'),
      NO_COLOR: '1',
      CLAUDE_PROJECT_DIR: '',
    },
  };
}

function hook(root: string, env: NodeJS.ProcessEnv, body: Record<string, unknown>) {
  return runNode(blackboxCli, ['hook', 'cursor'], root, env, JSON.stringify(body));
}

describe('cursor hooks', () => {
  it('denies a shell delete outside the project and asks on a destructive MCP tool', () => {
    const { root, env } = project();
    const denied = hook(root, env, {
      hook_event_name: 'beforeShellExecution',
      conversation_id: 's',
      cwd: root,
      command: 'rm -rf ../x',
    });
    expect(denied.status).toBe(0);
    const deny = JSON.parse(denied.stdout) as { permission: string; user_message: string; agent_message: string };
    expect(deny.permission).toBe('deny');
    expect(deny.user_message).toContain('SB-RM-OUTSIDE');
    expect(deny.agent_message).toContain('SB-RM-OUTSIDE');
    expect(denied.stdout).not.toContain('"permission":"allow"');

    const asked = hook(root, env, {
      hook_event_name: 'beforeMCPExecution',
      conversation_id: 's',
      cwd: root,
      tool_name: 'drop_database',
      mcp_server_name: 'db',
      tool_input: '{}',
    });
    const ask = JSON.parse(asked.stdout) as { permission: string; user_message: string; agent_message: string };
    expect(ask.permission).toBe('ask');
    expect(ask.user_message.length).toBeGreaterThan(0);
    expect(ask.agent_message.length).toBeGreaterThan(0);
    expect(asked.stdout).not.toContain('"permission":"allow"');
  });

  it('records a prompt and a stop with no stdout', () => {
    const { root, env } = project();
    const prompt = hook(root, env, {
      hook_event_name: 'beforeSubmitPrompt',
      conversation_id: 's',
      cwd: root,
      prompt: 'hello',
    });
    expect(prompt.status).toBe(0);
    expect(prompt.stdout).toBe('');
    const stop = hook(root, env, {
      hook_event_name: 'stop',
      conversation_id: 's',
      cwd: root,
      status: 'completed',
    });
    expect(stop.stdout).toBe('');
    const events = readEvents(root);
    expect(events.some((event) => event.hookEvent === 'beforeSubmitPrompt' && event.prompt === 'hello')).toBe(true);
    expect(events.some((event) => event.hookEvent === 'stop')).toBe(true);
  });

  it('restores a reverse edit and skips one that already had a preToolUse', () => {
    const { root, env } = project();
    const file = path.join(root, 'notes.txt');
    writeFileSync(file, 'next');
    const edited = hook(root, env, {
      hook_event_name: 'afterFileEdit',
      conversation_id: 'edit',
      cwd: root,
      file_path: file,
      edits: [{ old_string: 'hello', new_string: 'next' }],
    });
    expect(edited.status).toBe(0);
    expect(edited.stdout).toBe('');
    const saved = readTrash(root).find((item) => item.kind === 'reverse-edit');
    expect(saved?.originalPath).toBe(file);
    const snap = readEvents(root).find((event) => event.kind === 'snapshot');
    expect(JSON.stringify(snap)).not.toContain('hello');
    expect(JSON.stringify(snap)).not.toContain('old_string');
    expect(runNode(blackboxCli, ['trash', 'restore', saved?.id ?? ''], root, env).status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('hello');
    writeFileSync(file, 'later');
    const refused = runNode(blackboxCli, ['trash', 'restore', saved?.id ?? ''], root, env);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('changed since this edit was saved');
    expect(refused.stderr).toContain('--force');
    expect(readFileSync(file, 'utf8')).toBe('later');
    expect(runNode(blackboxCli, ['trash', 'restore', saved?.id ?? '', '--force'], root, env).status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('hello');

    const other = path.join(root, 'again.txt');
    writeFileSync(other, 'old');
    hook(root, env, {
      hook_event_name: 'preToolUse',
      conversation_id: 'write',
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: other },
    });
    writeFileSync(other, 'new');
    hook(root, env, {
      hook_event_name: 'afterFileEdit',
      conversation_id: 'write',
      cwd: root,
      file_path: other,
      edits: [{ old_string: 'old', new_string: 'new' }],
    });
    const again = readTrash(root).filter((item) => item.originalPath === other);
    expect(again.some((item) => item.kind === 'reverse-edit')).toBe(false);
    expect(again.some((item) => item.kind === 'file')).toBe(true);
  }, 30_000);
});

describe('cursor init', () => {
  it('installs the Agents Window events, keeps a user hook, and uninstalls only Black Box', () => {
    const { root, env } = project();
    const file = path.join(root, '.cursor', 'hooks.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        hooks: {
          beforeShellExecution: [
            { command: 'node C:/src/peritumai-agent-seatbelt/dist/cli.js hook cursor' },
            { command: 'echo user-hook' },
          ],
        },
      }),
    );
    const first = runNode(blackboxCli, ['init', '--cursor', '--yes'], root, env);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Replacing Seatbelt');
    const settings = JSON.parse(readFileSync(file, 'utf8')) as {
      version: number;
      hooks: Record<string, { command: string; timeout?: number; matcher?: string; failClosed?: boolean; async?: boolean }[]>;
    };
    expect(settings.version).toBe(1);
    expect(Object.keys(settings.hooks).sort()).toEqual(CURSOR_HOOKS.map((spec) => spec.name).sort());
    const shell = settings.hooks.beforeShellExecution ?? [];
    expect(shell.some((hook) => hook.command === 'echo user-hook')).toBe(true);
    const ours = shell.find((hook) => hook.command.includes('hook cursor'));
    expect(ours?.timeout).toBe(10);
    expect(ours?.failClosed).toBeUndefined();
    expect(ours?.async).toBeUndefined();
    if (process.platform === 'win32') expect(ours?.command.startsWith('& ')).toBe(true);
    else expect(ours?.command.startsWith('& ')).toBe(false);
    expect(settings.hooks.preToolUse?.[0]?.matcher).toBe('^(Write|Delete)$');
    expect(readFileSync(file, 'utf8')).not.toContain('"async"');
    const second = runNode(blackboxCli, ['init', '--cursor', '--yes'], root, env);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('already match');

    const strict = runNode(blackboxCli, ['init', '--cursor', '--strict', '--yes'], root, env);
    expect(strict.status).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('"failClosed": true');

    const removed = runNode(blackboxCli, ['uninstall', '--yes'], root, env);
    expect(removed.status).toBe(0);
    const left = readFileSync(file, 'utf8');
    expect(left).toContain('echo user-hook');
    expect(left).not.toContain('hook cursor');
  }, 30_000);

  it('leaves a hooks file unchanged when it is not version 1', () => {
    const { root, env } = project();
    const file = path.join(root, '.cursor', 'hooks.json');
    mkdirSync(path.dirname(file), { recursive: true });
    const body = '{ "version": 2, "hooks": {} }\n';
    writeFileSync(file, body);
    const result = runNode(blackboxCli, ['init', '--cursor', '--yes'], root, env);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('version 2');
    expect(readFileSync(file, 'utf8')).toBe(body);
  });
});
