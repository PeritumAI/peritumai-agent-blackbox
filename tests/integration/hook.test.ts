import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appendEvents } from '../../src/core/chain.js';
import type { EventDraft } from '../../src/core/events.js';
import { readEvents } from '../../src/core/verify.js';
import { blackboxCli, runNode } from '../helpers/run.js';
import claudeEvents from '../fixtures/claude/events.json' with { type: 'json' };
import cursorEvents from '../fixtures/cursor/events.json' with { type: 'json' };

const SECRET = 'AKIAIOSFODNN7EXAMPLE';
const EMAIL = 'person@example.com';
const BODY = 'FILEBODY-DO-NOT-STORE';
const EDIT = 'EDITBODY-DO-NOT-STORE';
const TRANSCRIPT = 'TRANSCRIPT-DO-NOT-STORE';

const CLAUDE = [
  'SessionStart', 'Setup', 'InstructionsLoaded', 'UserPromptSubmit', 'UserPromptExpansion', 'PreToolUse',
  'PreSkillShellCommand', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'PermissionDenied',
  'Notification', 'SubagentStart', 'SubagentStop', 'TaskCreated', 'TaskCompleted', 'Stop', 'StopFailure',
  'Interrupt', 'ConfigChange', 'CwdChanged', 'DirectoryAdded', 'WorktreeCreate', 'WorktreeRemove',
  'PreCompact', 'PostCompact', 'PreModelSwitch', 'PostModelSwitch', 'Elicitation', 'ElicitationResult',
  'SessionEnd',
];
const CURSOR = [
  'sessionStart', 'sessionEnd', 'beforeSubmitPrompt', 'beforeShellExecution', 'beforeMCPExecution',
  'beforeReadFile', 'preToolUse', 'postToolUse', 'postToolUseFailure', 'afterShellExecution',
  'afterMCPExecution', 'afterFileEdit', 'subagentStart', 'subagentStop', 'preCompact', 'stop',
  'afterAgentResponse', 'workspaceOpen',
];

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): { root: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-hook-'));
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

function fill(template: string, cwd: string, file: string): string {
  const escape = (value: string): string => JSON.stringify(value).slice(1, -1);
  return template.replaceAll('__FILE__', escape(file)).replaceAll('__CWD__', escape(cwd));
}

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) found.push(...walk(full));
    else found.push(full);
  }
  return found;
}

describe('hook fixtures', () => {
  it('covers every installed Claude and Agents Window event', () => {
    expect(claudeEvents.map((event) => event.hook_event_name)).toEqual(CLAUDE);
    expect(cursorEvents.map((event) => event.hook_event_name)).toEqual(CURSOR);
  });

  it('records both path styles, masks secrets, and drops read bodies and email', () => {
    const { root, env } = project();
    const posixCwd = root.replaceAll('\\', '/');
    const winCwd = root.replaceAll('/', '\\');
    const styles = [
      { cwd: posixCwd, file: 'src/app.ts' },
      { cwd: winCwd, file: `${winCwd}\\src\\app.ts` },
    ];
    const feeds: { agent: 'claude' | 'cursor'; template: string }[] = [];
    for (const style of styles) {
      for (const event of claudeEvents) feeds.push({ agent: 'claude', template: fill(JSON.stringify(event), style.cwd, style.file) });
      for (const event of cursorEvents) feeds.push({ agent: 'cursor', template: fill(JSON.stringify(event), style.cwd, style.file) });
    }
    for (const feed of feeds) {
      const result = runNode(blackboxCli, ['hook', feed.agent], root, env, feed.template);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe('');
    }
    const stored = readEvents(root);
    expect(stored.map((event) => event.seq)).toEqual(stored.map((_, index) => index + 1));
    expect(stored.some((event) => event.kind === 'blackbox_error')).toBe(false);
    expect(new Set(stored.map((event) => event.hookEvent))).toEqual(new Set([...CLAUDE, ...CURSOR]));
    const reads = stored.filter((event) => event.hookEvent === 'beforeReadFile');
    expect(reads).toHaveLength(2);
    const readPaths = reads.map((event) => (event.input as { file_path: string; size: number }).file_path);
    expect(readPaths).toContain('src/app.ts');
    expect(readPaths.some((item) => item.includes('\\') && item.endsWith('app.ts'))).toBe(true);
    for (const event of reads) expect((event.input as { size: number }).size).toBe(BODY.length);
    expect(stored.some((event) => JSON.stringify(event).includes('\\'))).toBe(true);
    expect(stored.some((event) => JSON.stringify(event.cwd).includes('/'))).toBe(true);
    const blob = walk(path.join(root, '.blackbox')).map((file) => readFileSync(file, 'utf8')).join('\n');
    expect(blob).not.toContain(SECRET);
    expect(blob).not.toContain(EMAIL);
    expect(blob).not.toContain(BODY);
    expect(blob).not.toContain(EDIT);
    expect(blob).not.toContain(TRANSCRIPT);
    expect(blob).toContain('⟦SECRET:AWS_KEY⟧');
    expect(blob).not.toContain('"raw"');
  }, 180_000);

  it('records an unparseable payload as an error and still prints nothing', () => {
    const { root, env } = project();
    const result = runNode(blackboxCli, ['hook', 'claude'], root, env, '{');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(readEvents(root)).toMatchObject([{ kind: 'blackbox_error', reason: 'unparseable hook input' }]);
  });
});

describe('log, verify, anchor', () => {
  it('filters the timeline, checks the chain, and prints an anchor line', () => {
    const { root, env } = project();
    const recent: EventDraft = {
      v: 1,
      ts: new Date().toISOString(),
      agent: 'claude-code',
      sessionId: 'keep',
      cwd: root,
      kind: 'pre_tool',
      tool: 'Bash',
      input: { command: 'rm -rf ../outside' },
      decision: 'deny',
      ruleId: 'SB-RM-OUTSIDE',
    };
    const old: EventDraft = {
      v: 1,
      ts: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      agent: 'claude-code',
      sessionId: 'drop',
      cwd: root,
      kind: 'pre_tool',
      tool: 'Bash',
      input: { command: 'echo ok' },
      decision: 'allow',
    };
    appendEvents([old, recent], { root });
    const listed = runNode(blackboxCli, ['log'], root, env);
    expect(listed.status).toBe(0);
    expect(listed.stdout).not.toMatch(/\u001b\[/);
    expect(listed.stdout).toContain('\t');
    expect(listed.stdout).toContain('BLOCKED');
    expect(listed.stdout).toContain('rm -rf ../outside');
    expect(listed.stdout).toContain('SB-RM-OUTSIDE');
    expect(listed.stdout).toContain('chain OK');
    const only = runNode(blackboxCli, ['log', '--only', 'blocked', '--session', 'keep', '--since', '1h'], root, env);
    expect(only.stdout).toContain('rm -rf ../outside');
    expect(only.stdout).not.toContain('echo ok');
    const json = runNode(blackboxCli, ['log', '--json', '--only', 'blocked'], root, env);
    const row = JSON.parse(json.stdout.trim()) as { decision?: string };
    expect(row.decision).toBe('deny');
    const verified = runNode(blackboxCli, ['verify'], root, env);
    expect(verified.status).toBe(0);
    expect(verified.stdout).toContain('chain ok');
    const anchor = runNode(blackboxCli, ['anchor'], root, env);
    expect(anchor.status).toBe(0);
    expect(anchor.stdout).toContain('seq 2');
    expect(anchor.stdout).toMatch(/Black Box anchor: seq=2 hash=[0-9a-f]{16}… \(/);
    const file = path.join(root, '.blackbox', 'log', readdirSync(path.join(root, '.blackbox', 'log')).find((name) => name.endsWith('.jsonl')) ?? '');
    const text = readFileSync(file, 'utf8').replace('echo ok', 'echo changed');
    writeFileSync(file, text);
    const broken = runNode(blackboxCli, ['verify', '--quiet'], root, env);
    expect(broken.status).toBe(1);
    expect(broken.stdout).toMatch(/^edited seq /);
    expect(broken.stderr).toBe('');
    expect(statSync(path.join(root, '.blackbox')).isDirectory()).toBe(true);
  }, 30_000);
});
