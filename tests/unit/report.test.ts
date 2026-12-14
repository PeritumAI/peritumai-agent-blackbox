import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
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
