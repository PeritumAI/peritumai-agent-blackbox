import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detailOf, runLog, statusOf } from '../../src/commands/log.js';
import { openCommand, runReport } from '../../src/commands/report.js';
import { appendEvents } from '../../src/core/chain.js';
import type { BlackBoxEvent, EventDraft } from '../../src/core/events.js';
import { GENESIS } from '../../src/core/events.js';
import type { Io } from '../../src/io.js';
import { METHOD_CORE, METHOD_EXTRA, reportFooter } from '../../src/report/copy.js';
import { escapeHtml } from '../../src/report/escape.js';
import { renderReport } from '../../src/report/html.js';
import { readEvents, verifyChain } from '../../src/core/verify.js';

const made: string[] = [];
const SECRET = 'AKIAIOSFODNN7EXAMPLE';
const PAYLOAD = '<script>alert(1)</script> "><img onerror=alert(1) src=x> javascript:alert(1)';

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-report-'));
  mkdirSync(path.join(root, '.git'));
  made.push(root);
  return root;
}

function draft(root: string, extra: Partial<EventDraft>): EventDraft {
  return { v: 1, agent: 'claude-code', sessionId: 'sess-1', cwd: root, kind: 'notification', ...extra };
}

function bare(extra: Partial<BlackBoxEvent>): BlackBoxEvent {
  return {
    v: 1,
    seq: extra.seq ?? 1,
    ts: '2026-12-14T14:02:11.000Z',
    agent: 'claude-code',
    sessionId: 's',
    cwd: 'C:/proj',
    kind: 'notification',
    prevHash: GENESIS,
    hash: 'ab'.repeat(32),
    ...extra,
  };
}

describe('escapeHtml', () => {
  it('escapes text and attribute characters', () => {
    expect(escapeHtml(`<script>alert(1)</script> & "'`)).toBe('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;&#39;');
  });
});

describe('incident report', () => {
  it('shows blocked, asked, snapshot, tamper, a masked secret, and both chain states', () => {
    const root = project();
    appendEvents(
      [
        draft(root, { kind: 'prompt', prompt: 'clean up', hookEvent: 'UserPromptSubmit' }),
        draft(root, { kind: 'pre_tool', tool: 'Bash', decision: 'deny', ruleId: 'SB-RM-OUTSIDE', reason: 'outside', input: { command: 'rm -rf ../x' } }),
        draft(root, { kind: 'pre_tool', tool: 'Bash', decision: 'ask', ruleId: 'SB-DB-DESTRUCTIVE', input: { command: 'npx prisma migrate reset' } }),
        draft(root, { kind: 'snapshot', tool: 'Bash', ruleId: 'SB-RM-INSIDE', snapshotIds: ['t_8f2c41'], reason: 'saved', input: { path: 'scripts/legacy' } }),
        draft(root, { kind: 'tamper_warning', tool: 'Edit', ruleId: 'SB-TAMPER-FILE', reason: 'settings changed', input: { file_path: '.claude/settings.json' } }),
        draft(root, { kind: 'notification', hookEvent: 'Notification', input: { command: `echo ${SECRET}` } }),
        draft(root, { kind: 'pre_tool', tool: 'Bash', decision: 'allow', input: { command: 'ls' } }),
        draft(root, { kind: 'blackbox_error', reason: 'stale lock broken' }),
      ],
      { root },
    );
    const events = readEvents(root);
    const html = renderReport(events, {
      project: root,
      verifyResult: verifyChain(root),
      trashIndex: [],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: '0.0.0',
    });
    expect(html).toContain('Blocked');
    expect(html).toContain('Asked');
    expect(html).toContain('Snapshot');
    expect(html).toContain('Tamper');
    expect(html).toContain('Recorded');
    expect(html).toContain('Recovered');
    expect(html).toContain('blackbox trash restore t_8f2c41');
    expect(html).toContain('⟦SECRET:AWS_KEY⟧');
    expect(html).not.toContain(SECRET);
    expect(html).toContain(METHOD_CORE);
    expect(html).toContain(METHOD_EXTRA);
    expect(html).toContain(reportFooter('0.0.0'));
    expect(html).toContain('verified to #');
    expect(html).toContain('<svg');
    expect(html).toContain('print-color-adjust:exact');
    const logFile = JSON.parse(readFileSync(path.join(root, '.blackbox', 'log', 'HEAD'), 'utf8')) as { file: string };
    const full = path.join(root, '.blackbox', 'log', logFile.file);
    const original = readFileSync(full, 'utf8');
    writeFileSync(full, original.replace('"seq":1', '"seq":9'));
    const broken = verifyChain(root);
    expect(broken.ok).toBe(false);
    const tampered = renderReport(events, {
      project: root,
      verifyResult: broken,
      trashIndex: [],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: '0.0.0',
    });
    expect(tampered).toContain('broken at #');
    expect(tampered).toContain('edited');
  });

  it('escapes every dynamic field', () => {
    const event = bare({
      sessionId: PAYLOAD,
      cwd: PAYLOAD,
      tool: PAYLOAD,
      ruleId: PAYLOAD,
      reason: PAYLOAD,
      prompt: PAYLOAD,
      hash: PAYLOAD,
      kind: 'pre_tool',
      decision: 'deny',
      input: { command: PAYLOAD, file_path: PAYLOAD, path: PAYLOAD },
      snapshotIds: [PAYLOAD],
    });
    const html = renderReport([event], {
      project: PAYLOAD,
      verifyResult: { ok: false, seq: 1, file: PAYLOAD, line: 1, problem: 'edited', warnings: [PAYLOAD] },
      trashIndex: [],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: PAYLOAD,
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('"><img');
    expect(html).not.toMatch(/href\s*=\s*["']javascript:/i);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&quot;&gt;&lt;img onerror=alert(1) src=x&gt;');
    expect(html).toContain('javascript:alert(1)');
  });

  it('stays under 2 MB for 5,000 events and notes the omitted rows', () => {
    const events = Array.from({ length: 5000 }, (_, n) => bare({ seq: n + 1, kind: 'notification', reason: `n${n}` }));
    const html = renderReport(events, {
      project: 'C:/proj',
      verifyResult: { ok: true, seq: 5000, hash: 'cd'.repeat(32), warnings: [] },
      trashIndex: [],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: '0.0.0',
    });
    expect(Buffer.byteLength(html)).toBeLessThan(2 * 1024 * 1024);
    expect(html).toContain('first 400 of 5000');
  });

  it('shows a snapshot that was not taken as NOT SAVED and leaves it out of the counts', () => {
    const events = [
      bare({
        kind: 'snapshot',
        tool: 'Bash',
        reason: 'Black Box could not save C:/proj/src/big to the trash: over the time limit. Nothing was copied.',
        input: { path: 'C:/proj/src/big', skipped: 'time-budget', failed: true },
      }),
      bare({
        seq: 2,
        kind: 'snapshot',
        tool: 'Bash',
        snapshotIds: ['t_huge'],
        reason: 'Black Box could not save C:/proj/src/huge to the trash: too large. Nothing was copied.',
        input: { path: 'C:/proj/src/huge', skipped: 'too-large', failed: true },
      }),
      bare({
        seq: 3,
        kind: 'snapshot',
        tool: 'Bash',
        snapshotIds: ['t_ok'],
        reason: 'Black Box saved notes.txt to the 7-day trash (t_ok).',
        input: { path: 'notes.txt' },
      }),
    ];
    const html = renderReport(events, {
      project: 'C:/proj',
      verifyResult: { ok: true, seq: 3, hash: 'ab'.repeat(32), warnings: [] },
      trashIndex: [],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: '0.0.0',
    });
    expect(statusOf(events[0]!)).toBe('not-saved');
    expect(statusOf(events[1]!)).toBe('not-saved');
    expect(statusOf(events[2]!)).toBe('snapshot');
    expect(html).toContain('NOT SAVED');
    expect(html).toContain('data-status="not-saved"');
    expect(html).toContain('data-filter="not-saved"');
    expect(html).toContain('Needs attention');
    expect(html).toContain('over the time limit. Nothing was copied.');
    expect(html).toContain('too large. Nothing was copied.');
    expect(html).toContain('<b>1</b><span>snapshots</span>');
    const files = html.slice(html.indexOf('<h2>Files changed</h2>'), html.indexOf('<h2>Method and limits</h2>'));
    expect(files).toContain('notes.txt');
    expect(files).toContain('copy in trash');
    expect(files).not.toContain('src/big');
    expect(files).not.toContain('src/huge');
    expect(html).toContain('<b>1</b><span>files changed</span>');
  });

  it('lists a saved copy once and skips a blocked write and an asked delete', () => {
    const events = [
      bare({
        kind: 'pre_tool',
        tool: 'Write',
        decision: 'deny',
        input: { file_path: '.claude/settings.json' },
      }),
      bare({
        seq: 2,
        kind: 'pre_tool',
        tool: 'Bash',
        decision: 'ask',
        input: { command: 'rm -rf docs', path: 'docs' },
      }),
      bare({
        seq: 3,
        kind: 'snapshot',
        tool: 'Bash',
        snapshotIds: ['t_notes'],
        input: { path: 'notes.txt' },
      }),
      bare({
        seq: 4,
        kind: 'pre_tool',
        tool: 'Bash',
        decision: 'allow',
        snapshotIds: ['t_notes'],
        input: { command: 'rm notes.txt' },
      }),
      bare({ seq: 5, kind: 'post_tool', tool: 'Write', input: { file_path: 'README.md' } }),
      bare({ seq: 6, kind: 'post_tool', tool: 'Edit', input: { file_path: 'README.md' } }),
      bare({ seq: 7, kind: 'post_tool', tool: 'MultiEdit', input: { file_path: 'src/app.ts' } }),
      bare({ seq: 8, kind: 'post_tool', tool: 'Write', decision: 'deny', input: { file_path: 'secret.txt' } }),
    ];
    const html = renderReport(events, {
      project: 'C:/proj',
      verifyResult: { ok: true, seq: 8, hash: 'ab'.repeat(32), warnings: [] },
      trashIndex: [{
        id: 't_notes',
        ts: '2026-12-14T14:02:11.000Z',
        kind: 'file',
        originalPath: 'notes.txt',
        size: 4,
        sessionId: 's',
      }],
      generatedAt: new Date('2026-12-14T14:20:00.000Z'),
      version: '0.0.0',
    });
    const files = html.slice(html.indexOf('<h2>Files changed</h2>'), html.indexOf('<h2>Method and limits</h2>'));
    expect(files).not.toContain('settings.json');
    expect(files).not.toContain('docs');
    expect(files).not.toContain('secret.txt');
    expect(files.match(/notes\.txt/g)).toHaveLength(1);
    expect(files).toContain('copy in trash');
    expect(files).toContain('blackbox trash restore t_notes');
    expect(files).toContain('README.md');
    expect(files).toContain('written 1');
    expect(files).toContain('edited 1');
    expect(files).toContain('src/app.ts');
    expect(html).toContain('<b>3</b><span>files changed</span>');
  });

  it('prefixes a detail that is only a reason', () => {
    expect(detailOf(bare({ kind: 'session_end', hookEvent: 'SessionEnd', reason: 'other' }))).toBe('SessionEnd (other)');
    expect(detailOf(bare({ kind: 'blackbox_error', reason: 'stale lock broken' }))).toBe('blackbox_error (stale lock broken)');
    expect(detailOf(bare({
      kind: 'pre_tool',
      tool: 'Bash',
      decision: 'deny',
      reason: 'outside',
      input: { command: 'rm -rf ../x' },
    }))).toBe('rm -rf ../x');
    expect(detailOf(bare({
      kind: 'snapshot',
      reason: 'Black Box saved notes.txt to the 7-day trash (t_ok).',
      input: { path: 'notes.txt' },
      snapshotIds: ['t_ok'],
    }))).toBe('notes.txt');
    const root = project();
    appendEvents([
      draft(root, { kind: 'session_end', hookEvent: 'SessionEnd', reason: 'other' }),
    ], { root });
    let stdout = '';
    const io: Io = {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write() { /* unused */ } },
      env: { NO_COLOR: '1' },
      cwd: root,
      isTTY: false,
      columns: 80,
    };
    expect(runLog({ ok: true, command: ['log'], flags: {}, positionals: [] }, io)).toBe(0);
    expect(stdout).toContain('SessionEnd (other)');
    expect(stdout).not.toMatch(/\tother(\t|$)/);
  });

  it('writes the latest session under .blackbox/reports and does not shell-join the open path', () => {
    const root = project();
    appendEvents([draft(root, { kind: 'notification', hookEvent: 'Notification', input: { command: 'ls' } })], { root });
    let stdout = '';
    const io: Io = {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write() { /* unused */ } },
      env: {},
      cwd: root,
      isTTY: false,
      columns: 80,
    };
    expect(runReport({ ok: true, command: ['report'], flags: {}, positionals: [] }, io)).toBe(0);
    expect(stdout).toContain('.blackbox');
    const written = stdout.replace('Black Box: wrote ', '').trim();
    expect(readFileSync(written, 'utf8')).toContain('Incident report');
    const tricky = 'C:\\temp\\a & b.html';
    const spec = openCommand(tricky, 'win32');
    expect(spec.cmd).toBe('cmd.exe');
    expect(spec.args.at(-1)).toBe(tricky);
    expect(spec.args.join(' ')).not.toContain('start C:');
  });
});
