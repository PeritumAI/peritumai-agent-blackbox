import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { appendEvents } from '../../src/core/chain.js';
import { blackboxCli } from '../helpers/run.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('closed stdout', () => {
  it('exits 0 when log stdout is closed after the first line', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-epipe-'));
    mkdirSync(path.join(root, '.git'));
    made.push(root);
    appendEvents(
      Array.from({ length: 800 }, (_, n) => ({
        v: 1 as const,
        agent: 'claude-code' as const,
        sessionId: 's',
        cwd: root,
        kind: 'notification' as const,
        reason: `line ${n} ${'x'.repeat(200)}`,
      })),
      { root },
    );
    const child = spawn(process.execPath, [blackboxCli, 'log'], {
      cwd: root,
      env: { ...process.env, NO_COLOR: '1' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const err: Buffer[] = [];
    child.stderr.on('data', (chunk: Buffer) => { err.push(chunk); });
    child.stdout.on('error', () => undefined);
    child.stderr.on('error', () => undefined);
    child.stdout.once('data', () => { child.stdout.destroy(); });
    const code = await new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('log did not exit'));
      }, 8000);
      child.on('close', (status) => {
        clearTimeout(timer);
        resolve(status);
      });
    });
    expect(code).toBe(0);
    expect(Buffer.concat(err).toString('utf8')).not.toMatch(/EPIPE|Error:/);
  });
});
