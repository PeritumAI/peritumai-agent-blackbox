import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runVerify } from '../../src/commands/verify.js';
import { appendEvents } from '../../src/core/chain.js';
import type { EventDraft } from '../../src/core/events.js';
import type { Io } from '../../src/io.js';
import { statusOf } from '../../src/commands/log.js';
import { readEvents, verifyChain } from '../../src/core/verify.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-torn-'));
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
    hookEvent: 'PreToolUse',
    tool: 'Bash',
    input: { command },
  };
}

function logFile(root: string): string {
  const name = readdirSync(path.join(root, '.blackbox', 'log')).find((item) => item.endsWith('.jsonl'));
  return path.join(root, '.blackbox', 'log', name ?? '');
}

describe('torn last line', () => {
  it('moves a trailing partial line when HEAD still names the line before it', () => {
    const root = project();
    appendEvents([draft(root, 'one')], { root });
    const file = logFile(root);
    appendFileSync(file, 'TORN-DEBRIS');
    const before = verifyChain(root);
    expect(before.ok).toBe(true);
    expect(before.warnings.some((line) => line.includes('torn line'))).toBe(true);
    let stderr = '';
    const io: Io = {
      stdout: { write() { /* chain ok is not the warning */ } },
      stderr: { write(chunk: string) { stderr += chunk; } },
      env: {},
      cwd: root,
      isTTY: false,
      columns: 80,
    };
    expect(runVerify({ ok: true, command: ['verify'], flags: {}, positionals: [] }, io)).toBe(0);
    expect(stderr).toContain('torn line');
    appendEvents([draft(root, 'two')], { root });
    expect(readFileSync(file, 'utf8')).not.toContain('TORN-DEBRIS');
    const tornDir = path.join(root, '.blackbox', 'log', 'torn');
    const name = readdirSync(tornDir).find((item) => item.endsWith('-2.txt'));
    expect(name).toBeDefined();
    expect(readFileSync(path.join(tornDir, name ?? ''), 'utf8')).toContain('TORN-DEBRIS');
    const moved = readEvents(root).find((event) => event.reason?.startsWith('torn line moved'));
    expect(moved).toBeDefined();
    if (moved) expect(statusOf(moved)).toBe('recovered');
    expect(verifyChain(root).ok).toBe(true);
  });

  it('keeps a torn line as unparseable when HEAD names that line', () => {
    const root = project();
    appendEvents([draft(root, 'one')], { root });
    const file = logFile(root);
    appendFileSync(file, 'TORN-DEBRIS');
    const headFile = path.join(root, '.blackbox', 'log', 'HEAD');
    const head = JSON.parse(readFileSync(headFile, 'utf8')) as { seq: number; hash: string; file: string };
    head.seq += 1;
    head.hash = 'ab'.repeat(32);
    writeFileSync(headFile, `${JSON.stringify(head)}\n`);
    const broken = verifyChain(root);
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.problem).toBe('unparseable');
    appendEvents([draft(root, 'two')], { root });
    expect(readFileSync(file, 'utf8')).toContain('TORN-DEBRIS');
    expect(existsSync(path.join(root, '.blackbox', 'log', 'torn'))).toBe(false);
  });
});
