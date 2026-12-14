import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@peritumai/seatbelt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@peritumai/seatbelt')>();
  return {
    ...actual,
    decide(): never {
      throw new Error('boom');
    },
  };
});

const { runHook } = await import('../../src/commands/hook.js');
const { readEvents } = await import('../../src/core/verify.js');

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('hook internal error', () => {
  it('exits 0 with no decision and records blackbox_error', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-err-'));
    mkdirSync(path.join(root, '.git'));
    made.push(root);
    let stdout = '';
    const code = await runHook('claude', {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write() { /* unused */ } },
      env: { ...process.env, CLAUDE_PROJECT_DIR: '' },
      cwd: root,
      isTTY: false,
      columns: 80,
      readStdin: async () => JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 's',
        cwd: root,
        tool_name: 'Bash',
        tool_input: { command: 'echo hi' },
      }),
    });
    expect(code).toBe(0);
    expect(stdout).toBe('');
    expect(readEvents(root)).toMatchObject([{ kind: 'blackbox_error', reason: 'internal error' }]);
  });
});
