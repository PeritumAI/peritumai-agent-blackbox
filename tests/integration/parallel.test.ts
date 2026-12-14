import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { blackboxCli } from '../helpers/run.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function once(root: string, env: NodeJS.ProcessEnv, command: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [blackboxCli, 'hook', 'claude'], { cwd: root, env, windowsHide: true });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (status) => {
      if (status !== 0) reject(new Error(`status ${status ?? 'null'} ${stderr}`));
      else resolve();
    });
    child.stdin.end(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 'parallel',
        cwd: root,
        tool_name: 'Bash',
        tool_input: { command },
      }),
    );
  });
}

describe('parallel appends', () => {
  it('drains pending and keeps seq 1..21 with no gaps', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-parallel-'));
    mkdirSync(path.join(root, '.git'));
    made.push(root);
    const env = {
      ...process.env,
      HOME: root,
      USERPROFILE: root,
      APPDATA: path.join(root, 'AppData'),
      NO_COLOR: '1',
      CLAUDE_PROJECT_DIR: '',
    };
    await Promise.all(Array.from({ length: 20 }, (_, n) => once(root, env, `echo ${n}`)));
    await once(root, env, 'echo drain');
    const logDir = path.join(root, '.blackbox', 'log');
    const name = readdirSync(logDir).find((item) => item.endsWith('.jsonl'));
    const text = readFileSync(path.join(logDir, name ?? ''), 'utf8');
    const rows = text.split('\n').filter((line) => line.length > 0);
    const events = rows.map((line) => JSON.parse(line) as { seq: number; input: { command: string }; kind: string });
    expect(events.map((event) => event.seq)).toEqual(Array.from({ length: 21 }, (_, n) => n + 1));
    expect(events.every((event) => event.kind === 'pre_tool')).toBe(true);
    const commands = new Set(events.map((event) => event.input.command));
    for (let n = 0; n < 20; n += 1) expect(commands.has(`echo ${n}`)).toBe(true);
    expect(readdirSync(path.join(root, '.blackbox', 'pending')).filter((item) => item.endsWith('.json'))).toEqual([]);
  }, 60_000);
});
