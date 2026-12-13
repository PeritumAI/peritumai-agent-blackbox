import { existsSync } from 'node:fs';
import { agents } from '@peritumai/seatbelt';
import { toDraft } from '../agents/bridge.js';
import { appendEvents } from '../core/chain.js';
import { now } from '../core/clock.js';
import type { BlackBoxAgent, EventDraft } from '../core/events.js';
import { projectRoot } from '../core/paths.js';
import type { Io } from '../io.js';
import { readStdin } from '../stdin.js';

function agentName(agent: string): BlackBoxAgent {
  return agent === 'cursor' ? 'cursor' : 'claude-code';
}

function note(root: string, agent: string, reason: string): void {
  const draft: EventDraft = {
    v: 1,
    agent: agentName(agent),
    sessionId: '',
    cwd: root,
    kind: 'blackbox_error',
    reason,
  };
  try {
    appendEvents([draft], { root });
  } catch {
    // The log itself failed. The hook still returns no decision.
  }
}

/**
 * Recording only. No decision and no snapshot. Exit 0 and no stdout on every path,
 * including an internal error (`docs/FAIL-OPEN.md`).
 */
export async function runHook(agent: string, io: Io): Promise<number> {
  if (agent !== 'claude' && agent !== 'cursor') return 0;
  const root = projectRoot(io.cwd);
  try {
    const text = await (io.readStdin ?? readStdin)();
    if (text.trim().length === 0) return 0;
    const event = agent === 'cursor' ? agents.cursor.parse(text, io.env) : agents.claude.parse(text, io.env);
    if (!event) {
      note(root, agent, 'unparseable hook input');
      return 0;
    }
    const store = event.cwd && existsSync(event.cwd) ? projectRoot(event.cwd) : root;
    appendEvents([toDraft(event, now())], { root: store });
    return 0;
  } catch {
    note(root, agent, 'internal error');
    return 0;
  }
}
