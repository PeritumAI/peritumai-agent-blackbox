import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { agents } from '@peritumai/seatbelt';
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/agents/act.js';
import { sleepMs } from '../../src/core/files.js';
import { readTrash } from '../../src/core/trash-store.js';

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
    expect(acted.drafts.some((draft) => {
      const input = draft.input as { skipped?: string } | undefined;
      return input?.skipped === 'time-budget';
    })).toBe(true);
    expect(readTrash(root)).toEqual([]);
  });
});
