import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLAUDE_HOOKS } from '../../src/agents/claude-install.js';
import { readEvents } from '../../src/core/verify.js';
import { blackboxCli, runNode } from '../helpers/run.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): { root: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-p3-'));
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

function hook(root: string, env: NodeJS.ProcessEnv, body: unknown) {
  return runNode(blackboxCli, ['hook', 'claude'], root, env, JSON.stringify(body));
}

describe('phase 3 hook', () => {
  it('delegates rules test for rm outside the project', () => {
    const { root, env } = project();
    const result = runNode(blackboxCli, ['rules', 'test', 'rm -rf ../x'], root, env);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('SB-RM-OUTSIDE');
    expect(result.stdout).toContain('BLOCKED');
  });

  it('blocks a delete outside the project and prints Seatbelt deny text', () => {
    const { root, env } = project();
    const outside = mkdtempSync(path.join(tmpdir(), 'blackbox-out-'));
    made.push(outside);
    const result = hook(root, env, {
      hook_event_name: 'PreToolUse',
      session_id: 's',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command: 'rm -rf ../outside-folder' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('SB-RM-OUTSIDE');
    expect(result.stdout).toContain('"permissionDecision":"deny"');
    const logged = readEvents(root);
    expect(logged.some((event) => event.decision === 'deny' && event.ruleId === 'SB-RM-OUTSIDE')).toBe(true);
    expect(result.stdout).not.toContain('permissionDecision":"allow"');
  });

  it('snapshots an inside delete, records it, and restores the file', () => {
    const { root, env } = project();
    const file = path.join(root, 'notes.txt');
    writeFileSync(file, 'original');
    const result = hook(root, env, {
      hook_event_name: 'PreToolUse',
      session_id: 's',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command: 'rm -rf notes.txt' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    const events = readEvents(root);
    expect(events.some((event) => event.kind === 'snapshot' && event.reason?.includes('Black Box saved'))).toBe(true);
    expect(events.some((event) => event.decision === 'allow' && event.ruleId === 'SB-RM-INSIDE')).toBe(true);
    rmSync(file);
    const id = events.find((event) => event.snapshotIds && event.snapshotIds.length > 0)?.snapshotIds?.[0] ?? '';
    const restored = runNode(blackboxCli, ['trash', 'restore', id], root, env);
    expect(restored.status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('original');
    writeFileSync(file, 'changed');
    const refused = runNode(blackboxCli, ['trash', 'restore', id], root, env);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('--force');
    expect(readFileSync(file, 'utf8')).toBe('changed');
  });

  it('blocks an edit of the hook settings and shows RECORDED for a session event', () => {
    const { root, env } = project();
    const denied = hook(root, env, {
      hook_event_name: 'PreToolUse',
      session_id: 's',
      cwd: root,
      tool_name: 'Write',
      tool_input: { file_path: path.join(root, '.claude', 'settings.json'), content: '{}' },
    });
    expect(denied.stdout).toContain('SB-TAMPER-FILE');
    const start = hook(root, env, { hook_event_name: 'SessionStart', session_id: 's', cwd: root, source: 'startup' });
    expect(start.status).toBe(0);
    expect(start.stdout).toBe('');
    const listed = runNode(blackboxCli, ['log'], root, env);
    expect(listed.stdout).toContain('RECORDED');
    expect(listed.stdout).toContain('BLOCKED');
    const lines = listed.stdout.split('\n').filter((line) => line.includes('SessionStart') || line.includes('session_start'));
    expect(lines.join('\n')).not.toContain('ALLOWED');
  });

  it('warns when the hook settings change after init', () => {
    const { root, env } = project();
    const init = runNode(blackboxCli, ['init', '--claude', '--yes'], root, env);
    expect(init.status).toBe(0);
    const file = path.join(root, '.claude', 'settings.json');
    writeFileSync(file, `${readFileSync(file, 'utf8').replace('"timeout": 10', '"timeout": 11')}`);
    const start = hook(root, env, { hook_event_name: 'SessionStart', session_id: 's', cwd: root, source: 'startup' });
    expect(start.stdout).toContain('systemMessage');
    expect(start.stdout).toContain('blackbox init');
    expect(start.stdout).toContain('additionalContext');
    expect(start.stdout).toContain('the user has been told');
    expect(readEvents(root).some((event) => event.kind === 'tamper_warning')).toBe(true);
  }, 30_000);
});

describe('phase 3 init', () => {
  it('refuses the Black Box and Seatbelt repositories', () => {
    for (const name of ['@peritumai/blackbox', '@peritumai/seatbelt']) {
      const { root, env } = project();
      writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name }));
      const result = runNode(blackboxCli, ['init', '--claude', '--yes'], root, env);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(name);
      expect(result.stderr).toContain('will not install');
    }
  });

  it('installs every Claude event, keeps a user hook, replaces Seatbelt, and is idempotent', () => {
    const { root, env } = project();
    const file = path.join(root, '.claude', 'settings.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify(
        {
          hooks: {
            PreToolUse: [
              {
                matcher: '*',
                hooks: [{ type: 'command', command: 'node', args: ['C:/src/peritumai-agent-seatbelt/dist/cli.js', 'hook', 'claude'], timeout: 10 }],
              },
              { matcher: 'MyTool', hooks: [{ type: 'command', command: 'echo user-hook' }] },
            ],
          },
        },
        null,
        2,
      ),
    );
    const first = runNode(blackboxCli, ['init', '--claude', '--yes'], root, env);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Replacing Seatbelt');
    expect(first.stdout).toContain('echo user-hook');
    const settings = JSON.parse(readFileSync(file, 'utf8')) as { hooks: Record<string, { matcher?: string; hooks: { async?: boolean; onFailure?: string; timeout?: number; command?: string; args?: string[] }[] }[]> };
    expect(readFileSync(path.join(root, '.gitignore'), 'utf8')).toContain('.blackbox/');
    expect(JSON.parse(readFileSync(path.join(root, '.blackbox', 'config.json'), 'utf8')).installedHooks[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    for (const spec of CLAUDE_HOOKS) {
      const groups = settings.hooks[spec.name] ?? [];
      const ours = groups.flatMap((group) => group.hooks).filter((hook) => (hook.args ?? []).includes('hook'));
      expect(ours.length).toBeGreaterThan(0);
      expect(ours[0]?.timeout).toBe(10);
      expect(ours[0]?.async).toBe(spec.sync ? undefined : true);
      expect(ours[0]?.onFailure).toBeUndefined();
      if (spec.matcher) expect(groups.some((group) => group.matcher === '*')).toBe(true);
    }
    expect(JSON.stringify(settings)).toContain('echo user-hook');
    expect(JSON.stringify(settings)).not.toContain('peritumai-agent-seatbelt');
    const text = readFileSync(file, 'utf8');
    const second = runNode(blackboxCli, ['init', '--claude', '--yes'], root, env);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('already match');
    expect(readFileSync(file, 'utf8')).toBe(text);
    const strict = runNode(blackboxCli, ['init', '--claude', '--strict', '--yes'], root, env);
    expect(strict.status).toBe(0);
    const tightened = JSON.parse(readFileSync(file, 'utf8')) as typeof settings;
    for (const spec of CLAUDE_HOOKS) {
      const ours = (tightened.hooks[spec.name] ?? []).flatMap((group) => group.hooks).filter((hook) => (hook.args ?? []).includes('hook'));
      expect(ours[0]?.onFailure).toBe(spec.sync ? 'block' : undefined);
    }
    const removed = runNode(blackboxCli, ['uninstall', '--yes'], root, env);
    expect(removed.status, `${removed.stderr}\n${removed.stdout}`).toBe(0);
    const left = JSON.parse(readFileSync(file, 'utf8')) as typeof settings;
    expect(JSON.stringify(left)).toContain('echo user-hook');
    expect(JSON.stringify(left)).not.toContain('"hook"');
  }, 30_000);

  it('leaves a non-JSON settings file unchanged', () => {
    const { root, env } = project();
    const file = path.join(root, '.claude', 'settings.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '{ not json');
    const result = runNode(blackboxCli, ['init', '--claude', '--yes'], root, env);
    expect(result.status).toBe(1);
    expect(readFileSync(file, 'utf8')).toBe('{ not json');
  }, 30_000);
});
