import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { agents } from '@peritumai/seatbelt';
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/agents/act.js';
import { appendEvents } from '../../src/core/chain.js';
import { sleepMs } from '../../src/core/files.js';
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

  it('says a folder over the size limit was not copied', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blackbox-huge-'));
    mkdirSync(path.join(root, '.git'));
    mkdirSync(path.join(root, '.blackbox'));
    made.push(root);
    writeFileSync(path.join(root, '.blackbox', 'config.json'), JSON.stringify({ snapshotMaxDirFiles: 0 }));
    const dir = path.join(root, 'src');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'a.txt'), 'a');
    const event = agents.claude.parse(
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 's',
        cwd: root,
        tool_name: 'Bash',
        tool_input: { command: 'rm -rf src' },
      }),
      {},
    );
    if (!event) throw new Error('expected a Claude event');
    const acted = act('claude', event, root, new Date('2026-12-14T13:24:59.000Z'));
    const missed = acted.drafts.find((draft) => draft.kind === 'snapshot');
    const missedPath = (missed?.input as { path?: string; skipped?: string; failed?: boolean } | undefined);
    expect(missedPath?.skipped).toBe('too-large');
    expect(missedPath?.failed).toBe(true);
    expect(missed?.reason).toBe(
      `Black Box could not save ${missedPath?.path} to the trash: too large. Nothing was copied.`,
    );
    expect(missed?.reason).not.toContain('Black Box saved');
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
