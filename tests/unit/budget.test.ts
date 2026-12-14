import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { agents, type AgentEvent } from '@peritumai/seatbelt';
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/agents/act.js';
import { runTrash } from '../../src/commands/trash.js';
import { appendEvents } from '../../src/core/chain.js';
import type { BlackBoxEvent } from '../../src/core/events.js';
import { sleepMs } from '../../src/core/files.js';
import { renderReport } from '../../src/report/html.js';
import { readTrash } from '../../src/core/trash-store.js';
import { readEvents } from '../../src/core/verify.js';

const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('snapshot budget', () => {
  it('asks when a slow file read runs past the budget and writes no index entry', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-budget-'));
    mkdirSync(path.join(root, '.git'));
    made.push(root);
    const file = path.join(root, 'notes.txt');
    writeFileSync(file, 'hello');
    const event = agents.claude.parse(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 's',
        cwd: root,
        tool_name: 'Bash',
        tool_input: { command: 'rm -rf notes.txt' },
      }),
      {},
    );
    if (!event) throw new Error('expected a Claude event');
    const acted = act('claude', event, root, new Date(), undefined, {
      startedAt: Date.now(),
      budgetMs: 30,
      readFile: () => {
        sleepMs(80);
        return Buffer.from('hello');
      },
    });
    expect(acted.stdout).toContain('"permissionDecision":"ask"');
    expect(acted.stdout).toContain('could not save');
    expect(acted.stdout).not.toContain('Black Box saved');
    const missed = acted.drafts.find((draft) => {
      const input = draft.input as { skipped?: string; path?: string } | undefined;
      return input?.skipped === 'time-budget';
    });
    const missedPath = (missed?.input as { path?: string } | undefined)?.path;
    expect(missed?.reason).toBe(
      `Black Box could not save ${missedPath} to the trash: over the time limit. Nothing was copied.`,
    );
    expect(readTrash(root)).toEqual([]);
  });

  it('says a folder with too many files was not copied', () => {
    const acted = deleteDir({ snapshotMaxDirFiles: 0 });
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const missedPath = missed?.input as { path?: string; skipped?: string; failed?: boolean } | undefined;
    expect(missedPath?.skipped).toBe('too-many-files');
    expect(missedPath?.failed).toBe(true);
    expect(missed?.reason).toBe(
      `Black Box could not save ${missedPath?.path} to the trash: too many files. Nothing was copied.`,
    );
    expect(missed?.reason).not.toContain('Black Box saved');
    expect(readTrash(acted.root)).toEqual([]);
  });

  it('says a folder over the size limit was not copied', () => {
    const acted = deleteDir({ snapshotMaxDirBytes: 1 });
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const missedPath = missed?.input as { path?: string; skipped?: string; failed?: boolean } | undefined;
    expect(missedPath?.skipped).toBe('size-limit');
    expect(missed?.reason).toBe(
      `Black Box could not save ${missedPath?.path} to the trash: over the size limit. Nothing was copied.`,
    );
    expect(readTrash(acted.root)).toEqual([]);
  });

  it('asks when a file is over the size cap, leaves the trash empty, and counts no snapshot', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-bigfile-'));
    mkdirSync(path.join(root, '.git'));
    mkdirSync(path.join(root, '.blackbox'));
    made.push(root);
    writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify({ snapshotMaxFileBytes: 8 }));
    writeFileSync(path.join(root, 'big.bin'), '0123456789');
    const event = claude(root, 'rm big.bin');
    const acted = act('claude', event, root, new Date('2026-12-14T13:24:59.000Z'));
    const text = [acted.stdout, ...acted.drafts.map((draft) => draft.reason ?? '')].join('\n');
    expect(acted.stdout).toContain('"permissionDecision":"ask"');
    expect(text).toContain('could not save');
    expect(text).not.toContain('Black Box saved');
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const input = missed?.input as { skipped?: string; failed?: boolean } | undefined;
    expect(input?.skipped).toBe('too-large');
    expect(input?.failed).toBe(true);
    expect(missed?.reason).toContain('too large');
    expect(readTrash(root)).toEqual([]);
    let listed = '';
    const code = runTrash(
      { ok: true, command: ['trash', 'list'], flags: {}, positionals: [] },
      {
        stdout: { write(chunk: string) { listed += chunk; } },
        stderr: { write() { /* unused */ } },
        env: process.env,
        cwd: root,
        isTTY: false,
        columns: 80,
      },
    );
    expect(code).toBe(0);
    expect(listed).toBe('Black Box: trash is empty.\n');
    const events = asEvents(acted.drafts);
    const html = renderReport(events, {
      project: root,
      verifyResult: { ok: true, seq: events.length, hash: 'cd'.repeat(32), warnings: [] },
      trashIndex: [],
      generatedAt: new Date('2026-12-14T13:24:59.000Z'),
      version: '1.0.0',
    });
    expect(html).toContain('<b>0</b><span>snapshots</span>');
    expect(html).toContain('NOT SAVED');
  });

  it('stamps the snapshot with the tool event time', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-stamp-'));
    mkdirSync(path.join(root, '.git'));
    made.push(root);
    const file = path.join(root, 'notes.txt');
    writeFileSync(file, 'hello');
    const at = new Date('2026-12-14T13:24:59.000Z');
    const event = agents.claude.parse(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 's',
        cwd: root,
        tool_name: 'Bash',
        tool_input: { command: 'rm notes.txt' },
      }),
      {},
    );
    if (!event) throw new Error('expected a Claude event');
    const acted = act('claude', event, root, at);
    const snap = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const tool = acted.drafts.find((draft) => draft.kind === 'pre_tool');
    expect(snap?.ts).toBe(at.toISOString());
    expect(tool?.ts).toBe(at.toISOString());
    let tick = 0;
    appendEvents(acted.drafts, {
      root,
      now: () => new Date(Date.parse('2026-12-14T13:25:03.000Z') + tick++ * 1000),
    });
    const stored = readEvents(root);
    const saved = stored.find((row) => row.kind === 'snapshot');
    const decided = stored.find((row) => row.kind === 'pre_tool');
    expect(saved?.ts).toBe('2026-12-14T13:24:59.000Z');
    expect(decided?.ts).toBe('2026-12-14T13:24:59.000Z');
  });
});

function claude(root: string, command: string): AgentEvent {
  const event = agents.claude.parse(
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      session_id: 's',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command },
    }),
    {},
  );
  if (!event) throw new Error('expected a Claude event');
  return event;
}

function deleteDir(settings: { snapshotMaxDirFiles?: number; snapshotMaxDirBytes?: number }): { root: string; drafts: ReturnType<typeof act>['drafts'] } {
  const root = mkdtempSync(path.join(tmpdir(), 'blackbox-huge-'));
  mkdirSync(path.join(root, '.git'));
  mkdirSync(path.join(root, '.blackbox'));
  made.push(root);
  writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify(settings));
  const dir = path.join(root, 'src');
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'a.txt'), 'hello');
  return { root, drafts: act('claude', claude(root, 'rm -rf src'), root, new Date('2026-12-14T13:24:59.000Z')).drafts };
}

function asEvents(drafts: ReturnType<typeof act>['drafts']): BlackBoxEvent[] {
  return drafts.map((draft, index) => ({
    ...draft,
    seq: index + 1,
    ts: draft.ts ?? '2026-12-14T13:24:59.000Z',
    prevHash: 'ab'.repeat(32),
    hash: 'cd'.repeat(32),
  }));
}
