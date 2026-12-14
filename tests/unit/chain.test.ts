import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runVerify } from '../../src/commands/verify.js';
import { appendEvents } from '../../src/core/chain.js';
import { resetClock, useClock } from '../../src/core/clock.js';
import type { EventDraft } from '../../src/core/events.js';
import type { Io } from '../../src/io.js';
import { lockPath } from '../../src/core/paths.js';
import { readEvents, verifyChain } from '../../src/core/verify.js';

const made: string[] = [];
const SECRET = 'AKIAIOSFODNN7EXAMPLE';

afterEach(() => {
  resetClock();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-chain-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

function draft(root: string, command: string, extra: Partial<EventDraft> = {}): EventDraft {
  return {
    v: 1,
    agent: 'claude-code',
    sessionId: 's',
    cwd: root,
    kind: 'pre_tool',
    hookEvent: 'PreToolUse',
    tool: 'Bash',
    input: { command },
    ...extra,
  };
}

function lines(root: string): { file: string; text: string }[] {
  const dir = path.join(root, '.blackbox', 'log');
  const names = readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort();
  const found: { file: string; text: string }[] = [];
  for (const name of names) {
    const text = readFileSync(path.join(dir, name), 'utf8');
    for (const line of text.split('\n')) {
      if (line.length > 0) found.push({ file: name, text: line });
    }
  }
  return found;
}

function rewrite(root: string, file: string, next: string): void {
  writeFileSync(path.join(root, '.blackbox', 'log', file), next);
}

describe('appendEvents', () => {
  it('chains across a UTC day boundary', () => {
    const root = project();
    useClock(() => new Date('2026-12-13T23:30:00.000Z'));
    appendEvents([draft(root, 'one')], { root });
    useClock(() => new Date('2026-12-14T00:30:00.000Z'));
    appendEvents([draft(root, 'two')], { root });
    const stored = lines(root).map((row) => JSON.parse(row.text) as { seq: number; prevHash: string; hash: string });
    expect(lines(root).map((row) => row.file)).toEqual(['2026-12-13.jsonl', '2026-12-14.jsonl']);
    expect(stored.map((event) => event.seq)).toEqual([1, 2]);
    expect(stored[1]?.prevHash).toBe(stored[0]?.hash);
    expect(verifyChain(root)).toMatchObject({ ok: true, seq: 2 });
  });

  it('names an edited seq, a missing line, and a swap', () => {
    const root = project();
    appendEvents([draft(root, 'one'), draft(root, 'two'), draft(root, 'three')], { root });
    const file = lines(root)[0]?.file ?? '';
    const original = lines(root).map((row) => row.text);

    const edited = JSON.parse(original[1] ?? '{}') as { input: { command: string }; seq: number };
    edited.input.command = 'echo changed';
    rewrite(root, file, [original[0], JSON.stringify(edited), original[2], ''].join('\n'));
    expect(verifyChain(root)).toMatchObject({ ok: false, problem: 'edited', seq: edited.seq, file });

    rewrite(root, file, [original[0], original[2], ''].join('\n'));
    expect(verifyChain(root)).toMatchObject({ ok: false, problem: 'missing' });

    rewrite(root, file, [original[0], original[2], original[1], ''].join('\n'));
    expect(verifyChain(root)).toMatchObject({ ok: false, problem: 'reordered' });

    rewrite(root, file, [original[0], 'not-json', original[2], ''].join('\n'));
    expect(verifyChain(root)).toMatchObject({ ok: false, problem: 'unparseable' });
  });

  it('reports a cut-off tail and a deleted day from HEAD, and warns when HEAD is gone', () => {
    const root = project();
    useClock(() => new Date('2026-12-13T12:00:00.000Z'));
    appendEvents([draft(root, 'a'), draft(root, 'b'), draft(root, 'c'), draft(root, 'd'), draft(root, 'e')], { root });
    const day = lines(root);
    rewrite(root, '2026-12-13.jsonl', `${day.slice(0, 2).map((row) => row.text).join('\n')}\n`);
    expect(verifyChain(root)).toMatchObject({ ok: false, problem: 'missing', seq: 5 });
    expect(verifyText(root)).toBe('missing seq 3\u20135 (after line 2)\n');

    const other = project();
    useClock(() => new Date('2026-12-13T12:00:00.000Z'));
    appendEvents([draft(other, 'a'), draft(other, 'b')], { root: other });
    useClock(() => new Date('2026-12-14T12:00:00.000Z'));
    appendEvents([draft(other, 'c'), draft(other, 'd')], { root: other });
    rmSync(path.join(other, '.blackbox', 'log', '2026-12-14.jsonl'));
    const head = JSON.parse(readFileSync(path.join(other, '.blackbox', 'log', 'HEAD'), 'utf8')) as { seq: number };
    expect(verifyChain(other)).toMatchObject({ ok: false, problem: 'missing', seq: head.seq });
    expect(verifyText(other)).toBe('missing seq 3\u20134 (after line 2)\n');

    rmSync(path.join(other, '.blackbox', 'log', 'HEAD'));
    const open = verifyChain(other);
    expect(open.ok).toBe(true);
    expect(open.warnings.join('\n')).toContain('HEAD is missing');
  });

  it('keeps sample secrets out of the log', () => {
    const root = project();
    appendEvents(
      [
        draft(root, `echo ${SECRET}`, {
          prompt: `prompt ${SECRET}`,
          reason: `because ${SECRET}`,
          output: { ok: true, summary: `result ${SECRET}` },
        }),
      ],
      { root },
    );
    const tree = readFileSync(path.join(root, '.blackbox', 'log', lines(root)[0]?.file ?? ''), 'utf8');
    const head = readFileSync(path.join(root, '.blackbox', 'log', 'HEAD'), 'utf8');
    expect(tree + head).not.toContain(SECRET);
    expect(tree).toContain('⟦SECRET:AWS_KEY⟧');
    const event = JSON.parse(lines(root)[0]?.text ?? '{}') as { masked?: string[]; raw?: unknown };
    expect(event.masked).toContain('secret.aws_access_key');
    expect(event.raw).toBeUndefined();
  });

  it('truncates with the project limit', () => {
    const root = project();
    mkdirSync(path.join(root, '.blackbox'));
    writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify({ maxInputChars: 4 }));
    appendEvents([draft(root, 'abcdefghij')], { root });
    const event = JSON.parse(lines(root)[0]?.text ?? '{}') as { input: { command: string } };
    expect(event.input.command).toBe('abcd…⟦truncated 6 chars⟧');
  });

  it('breaks a stale lock and parks an event when the lock is held', () => {
    const root = project();
    mkdirSync(path.join(root, '.blackbox'));
    const stale = new Date(Date.now() - 60_000).toISOString();
    writeFileSync(lockPath(root), `999\n${stale}\n`);
    appendEvents([draft(root, 'after-stale')], { root });
    expect(readEvents(root).some((event) => event.reason === 'stale lock broken')).toBe(true);
    expect(readEvents(root).some((event) => event.kind === 'pre_tool')).toBe(true);

    const busy = project();
    mkdirSync(path.join(busy, '.blackbox'));
    writeFileSync(lockPath(busy), `${process.pid}\n${new Date().toISOString()}\n`);
    const parked = appendEvents([draft(busy, 'parked', { ts: '2026-12-13T00:00:00.000Z' })], {
      root: busy,
      settings: { lockWaitMs: 120, staleLockMs: 60_000 },
    });
    expect(parked).toEqual({ ok: false, pending: true });
    expect(readFileSync(path.join(busy, '.blackbox', 'pending', readPendingName(busy)), 'utf8')).not.toContain('seq');
    rmSync(lockPath(busy));
    appendEvents([draft(busy, 'next', { ts: '2026-12-13T00:00:02.000Z' })], { root: busy });
    const stored = readEvents(busy);
    expect(stored.map((event) => event.seq)).toEqual([1, 2]);
    expect(stored.map((event) => (event.input as { command: string }).command)).toEqual(['parked', 'next']);
  });

  it('continues from the last line when a crash skips the HEAD rename', () => {
    const root = project();
    appendEvents([draft(root, 'one')], { root });
    const head = readFileSync(path.join(root, '.blackbox', 'log', 'HEAD'), 'utf8');
    appendEvents([draft(root, 'two')], { root });
    writeFileSync(path.join(root, '.blackbox', 'log', 'HEAD'), head);
    appendEvents([draft(root, 'three')], { root });
    expect(verifyChain(root).ok).toBe(true);
    const stored = readEvents(root);
    expect(stored.map((event) => event.seq)).toEqual([1, 2, 3, 4]);
    expect(new Set(stored.map((event) => event.seq)).size).toBe(stored.length);
    expect(stored.map((event) => event.reason ?? (event.input as { command?: string }).command)).toEqual([
      'one',
      'two',
      'HEAD rebuilt',
      'three',
    ]);
  });
});

function readPendingName(root: string): string {
  return readdirSync(path.join(root, '.blackbox', 'pending')).find((name) => name.endsWith('.json')) ?? '';
}

function verifyText(root: string): string {
  let stdout = '';
  const io: Io = {
    stdout: { write(chunk: string) { stdout += chunk; } },
    stderr: { write() { /* The chain line is on stdout. */ } },
    env: process.env,
    cwd: root,
    isTTY: false,
    columns: 80,
  };
  runVerify({ ok: true, command: ['verify'], flags: {}, positionals: [] }, io);
  return stdout;
}
