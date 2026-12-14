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

function claudeProjectDir(agent: string, env: NodeJS.ProcessEnv): string | undefined {
  if (agent !== 'claude') return undefined;
  const dir = env.CLAUDE_PROJECT_DIR;
  if (typeof dir !== 'string' || dir.length === 0) return undefined;
  return projectRoot(dir);
}

function workspaceRoot(raw: unknown): string | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const roots = (raw as Record<string, unknown>).workspace_roots;
  if (!Array.isArray(roots) || typeof roots[0] !== 'string' || roots[0].length === 0) return undefined;
  return projectRoot(roots[0]);
}

/**
 * One log per project. Never `event.cwd`: a hook whose cwd is another folder
 * would open a second chain. Claude sets `CLAUDE_PROJECT_DIR`. The Agents
 * Window sends `workspace_roots`. Otherwise use the hook process cwd.
 */
function storeFor(agent: string, raw: unknown, io: Io): string {
  return claudeProjectDir(agent, io.env) ?? workspaceRoot(raw) ?? projectRoot(io.cwd);
}

/**
 * Recording only. No decision and no snapshot. Exit 0 and no stdout on every path,
 * including an internal error (`docs/FAIL-OPEN.md`).
 */
export async function runHook(agent: string, io: Io): Promise<number> {
  if (agent !== 'claude' && agent !== 'cursor') return 0;
  let store = storeFor(agent, undefined, io);
  try {
    const text = await (io.readStdin ?? readStdin)();
    if (text.trim().length === 0) return 0;
    const event = agent === 'cursor' ? agents.cursor.parse(text, io.env) : agents.claude.parse(text, io.env);
    if (!event) {
      note(store, agent, 'unparseable hook input');
      return 0;
    }
    store = storeFor(agent, event.raw, io);
    appendEvents([toDraft(event, now())], { root: store });
    return 0;
  } catch {
    note(store, agent, 'internal error');
    return 0;
  }
}
