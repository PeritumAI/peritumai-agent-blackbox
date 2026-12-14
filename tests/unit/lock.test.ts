import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { runLog, statusOf } from '../../src/commands/log.js';
import { appendEvents } from '../../src/core/chain.js';
import type { EventDraft } from '../../src/core/events.js';
import type { Io } from '../../src/io.js';
import { lockPath } from '../../src/core/paths.js';
import { readEvents } from '../../src/core/verify.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-lock-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

function draft(root: string, command: string): EventDraft {
  return {
    v: 1,
    agent: 'claude-code',
    sessionId: 's',
    cwd: root,
    kind: 'pre_tool',
    tool: 'Bash',
    input: { command },
  };
}

function deadPid(): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', 'process.exit(0)'], { windowsHide: true });
    if (!child.pid) {
      reject(new Error('no pid'));
      return;
    }
    const pid = child.pid;
    child.on('exit', () => resolve(pid));
    child.on('error', reject);
  });
}

describe('dead lock holder', () => {
  it('breaks a lock whose pid is not running without waiting', async () => {
    const root = project();
    mkdirSync(path.join(root, '.blackbox'));
    const pid = await deadPid();
    writeFileSync(lockPath(root), `${pid}\n${new Date().toISOString()}\n`);
    const started = Date.now();
    appendEvents([draft(root, 'after-dead')], {
      root,
      settings: { lockWaitMs: 5000, staleLockMs: 60_000 },
    });
    expect(Date.now() - started).toBeLessThan(2000);
    const recovered = readEvents(root).find((event) => event.reason === 'stale lock broken');
    expect(recovered).toBeDefined();
    expect(statusOf(recovered ?? readEvents(root)[0]!)).toBe('recovered');
    appendEvents([{ v: 1, agent: 'claude-code', sessionId: '', cwd: root, kind: 'blackbox_error', reason: 'internal error' }], { root });
    let stdout = '';
    const io: Io = {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write() { /* unused */ } },
      env: { NO_COLOR: '1' },
      cwd: root,
      isTTY: false,
      columns: 80,
    };
    runLog({ ok: true, command: ['log'], flags: {}, positionals: [] }, io);
    expect(stdout).toContain('RECOVERED');
    const errorLine = stdout.split('\n').find((line) => line.includes('internal error'));
    expect(errorLine).toContain('ERROR');
    expect(errorLine).not.toContain('RECOVERED');
  });
});
