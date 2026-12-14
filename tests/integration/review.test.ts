import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import defaults from '../../content/blackbox-defaults.json' with { type: 'json' };
import { runHook } from '../../src/commands/hook.js';
import type { Io } from '../../src/io.js';
import { readEvents } from '../../src/core/verify.js';
import claudeEvents from '../fixtures/claude/events.json' with { type: 'json' };
import cursorEvents from '../fixtures/cursor/events.json' with { type: 'json' };

const KEY = 'AKIAIOSFODNN7EXAMPLE';
const SLACK = 4096;
const LIMIT = defaults.defaults.maxOutputChars;
const made: string[] = [];
const leaks = [path.resolve('/Users/ada/proj'), path.resolve('/home/ada/proj'), path.resolve('C:/Users/ada/proj')];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const dir of new Set(leaks)) rmSync(path.join(dir, '.blackbox'), { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-review-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

function hookIo(cwd: string, stdin: string, env: NodeJS.ProcessEnv = {}): { io: Io; out(): string } {
  let stdout = '';
  return {
    io: {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write() { /* Hook failures stay silent. */ } },
      env: { ...process.env, CLAUDE_PROJECT_DIR: '', ...env },
      cwd,
      isTTY: false,
      columns: 80,
      readStdin: async () => stdin,
    },
    out: () => stdout,
  };
}

function logBlob(root: string): string {
  const dir = path.join(root, '.blackbox', 'log');
  return readdirSync(dir).map((name) => readFileSync(path.join(dir, name), 'utf8')).join('\n');
}

function note(cwd: string): string {
  return JSON.stringify({ hook_event_name: 'Notification', session_id: 's', cwd, message: 'hi' });
}

function toolResponse(cwd: string, response: string): string {
  return JSON.stringify({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    cwd,
    tool_name: 'Bash',
    tool_input: { command: 'echo hi' },
    tool_response: response,
  });
}

function fill(template: string, cwd: string, file: string): string {
  const escape = (value: string): string => JSON.stringify(value).slice(1, -1);
  return template.replaceAll('__FILE__', escape(file)).replaceAll('__CWD__', escape(cwd));
}

function noise(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[(bytes[i] ?? 0) % alphabet.length] ?? 'a';
  return out;
}

describe('phase 2 review', () => {
  it('keeps one log when the payload cwd is another folder', async () => {
    const root = project();
    const other = project();
    const elsewhere = project();
    const direct = hookIo(root, note(other));
    expect(await runHook('claude', direct.io)).toBe(0);
    expect(direct.out()).toBe('');
    expect(existsSync(path.join(other, '.blackbox'))).toBe(false);
    expect(readEvents(root).map((event) => event.cwd)).toEqual([other]);

    const fromEnv = hookIo(other, note(elsewhere), { CLAUDE_PROJECT_DIR: root });
    expect(await runHook('claude', fromEnv.io)).toBe(0);
    expect(existsSync(path.join(other, '.blackbox'))).toBe(false);
    expect(existsSync(path.join(elsewhere, '.blackbox'))).toBe(false);
    expect(readEvents(root).map((event) => event.cwd)).toEqual([other, elsewhere]);

    const cursor = hookIo(elsewhere, JSON.stringify({
      hook_event_name: 'sessionStart',
      conversation_id: 'c',
      cwd: other,
      workspace_roots: [root],
      user_email: 'person@example.com',
    }), { CLAUDE_PROJECT_DIR: other });
    expect(await runHook('cursor', cursor.io)).toBe(0);
    expect(cursor.out()).toBe('');
    expect(existsSync(path.join(elsewhere, '.blackbox'))).toBe(false);
    expect(existsSync(path.join(other, '.blackbox'))).toBe(false);
    const last = readEvents(root).at(-1);
    expect(last?.hookEvent).toBe('sessionStart');
    expect(last?.cwd).toBe(other);
    expect(logBlob(root)).not.toContain('person@example.com');
  });

  it('stores forward-slash paths exactly as given', async () => {
    const root = project();
    const samples = [
      { cwd: '/Users/ada/proj', file: '/Users/ada/proj/src/app.ts' },
      { cwd: '/home/ada/proj', file: '/home/ada/proj/src/app.ts' },
      { cwd: 'C:/Users/ada/proj', file: 'C:/Users/ada/proj/src/app.ts' },
    ];
    for (const sample of samples) {
      for (const event of claudeEvents) {
        expect(await runHook('claude', hookIo(root, fill(JSON.stringify(event), sample.cwd, sample.file)).io)).toBe(0);
      }
      for (const event of cursorEvents) {
        expect(await runHook('cursor', hookIo(root, fill(JSON.stringify(event), sample.cwd, sample.file)).io)).toBe(0);
      }
    }
    const stored = readEvents(root);
    for (const sample of samples) {
      expect(stored.some((event) => event.cwd === sample.cwd)).toBe(true);
      const paths = stored.flatMap((event) => {
        if (typeof event.input !== 'object' || event.input === null) return [];
        const filePath = (event.input as { file_path?: unknown }).file_path;
        return typeof filePath === 'string' ? [filePath] : [];
      });
      expect(paths).toContain(sample.file);
    }
    for (const dir of leaks) expect(existsSync(path.join(dir, '.blackbox'))).toBe(false);
  }, 60_000);

  it('records a million-character tool response in under 200 ms', async () => {
    const root = project();
    await runHook('claude', hookIo(root, toolResponse(root, 'warmup')).io);
    const repeated = 'x'.repeat(1_000_000);
    const encoded = randomBytes(750_000).toString('base64');
    const repeatedMs = await timed(root, repeated);
    const encodedMs = await timed(root, encoded);
    expect(repeatedMs).toBeLessThan(200);
    expect(encodedMs).toBeLessThan(200);
    const blob = logBlob(root);
    expect(blob).not.toContain('x'.repeat(LIMIT + 1));
    expect(blob).not.toContain(encoded.slice(LIMIT + SLACK, LIMIT + SLACK + 40));
    expect(readEvents(root).some((event) => event.hookEvent === 'PostToolUse')).toBe(true);
  }, 30_000);

  it('does not store an AWS key split by the first cut', async () => {
    const root = project();
    const cut = LIMIT + SLACK;
    const partial = KEY.slice(0, 10);
    const plain = `${'x'.repeat(cut - partial.length)}${KEY}yyyy`;
    const split = `${noise(cut - partial.length - 1)} ${KEY}yyyy`;
    const across = `${'q'.repeat(LIMIT - 5)} ${KEY} ${'z'.repeat(100)}`;
    expect(await runHook('claude', hookIo(root, toolResponse(root, plain)).io)).toBe(0);
    expect(await runHook('claude', hookIo(root, toolResponse(root, split)).io)).toBe(0);
    expect(await runHook('claude', hookIo(root, toolResponse(root, across)).io)).toBe(0);
    const blob = logBlob(root);
    expect(blob).not.toContain(KEY);
    expect(blob).not.toContain(partial);
    expect(blob).not.toContain(KEY.slice(10));
    expect(blob).not.toContain('AKIA');
  });

  it('stores beforeReadFile size in UTF-8 bytes', async () => {
    const root = project();
    const content = 'café';
    const call = hookIo(root, JSON.stringify({
      hook_event_name: 'beforeReadFile',
      conversation_id: 'c',
      cwd: root,
      file_path: 'notes.txt',
      content,
      user_email: 'person@example.com',
    }));
    expect(await runHook('cursor', call.io)).toBe(0);
    const input = readEvents(root)[0]?.input as { file_path: string; size: number };
    expect(input).toEqual({ file_path: 'notes.txt', size: Buffer.byteLength(content, 'utf8') });
    expect(input.size).toBeGreaterThan(content.length);
    expect(logBlob(root)).not.toContain(content);
  });
});

async function timed(root: string, response: string): Promise<number> {
  const started = performance.now();
  const code = await runHook('claude', hookIo(root, toolResponse(root, response)).io);
  const elapsed = performance.now() - started;
  expect(code).toBe(0);
  return elapsed;
}
