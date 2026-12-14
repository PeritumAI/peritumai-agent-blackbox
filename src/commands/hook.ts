import { agents } from '@peritumai/seatbelt';
import { act, denyIfClosed, type Held } from '../agents/act.js';
import { actCursor } from '../agents/cursor-hook.js';
import { appendEvents, readHead } from '../core/chain.js';
import { now } from '../core/clock.js';
import type { BlackBoxAgent, EventDraft } from '../core/events.js';
import { mismatchedHooks, tamperText } from '../core/fingerprint.js';
import { projectRoot } from '../core/paths.js';
import { maybePurge } from '../core/trash-maintain.js';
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

/** One log per project. Never `event.cwd`. */
function storeFor(agent: string, raw: unknown, io: Io): string {
  return claudeProjectDir(agent, io.env) ?? workspaceRoot(raw) ?? projectRoot(io.cwd);
}

const AGENT_NOTE = 'Black Box: hook settings changed since init; the user has been told.';

function withMessage(stdout: string, message: string | undefined, sessionStart: boolean, agentName: string): string {
  if (!message) return stdout;
  if (agentName === 'cursor' && sessionStart) {
    return `${JSON.stringify({ additional_context: message, user_message: message })}\n`;
  }
  const agent = sessionStart
    ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: AGENT_NOTE } }
    : {};
  const trimmed = stdout.trim();
  if (trimmed.length === 0) return `${JSON.stringify({ systemMessage: message, ...agent })}\n`;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed === 'object' && parsed !== null) {
      parsed.systemMessage = message;
      if (sessionStart) parsed.hookSpecificOutput = agent.hookSpecificOutput;
      return `${JSON.stringify(parsed)}\n`;
    }
  } catch {
    // The decision text stays. The warning is a separate JSON object.
  }
  return `${JSON.stringify({ systemMessage: message, ...agent })}\n${stdout}`;
}

function tamperDrafts(root: string, drafts: EventDraft[]): { drafts: EventDraft[]; message?: string; session: boolean } {
  const session = drafts.some((draft) => draft.hookEvent === 'SessionStart' || draft.hookEvent === 'sessionStart');
  const seq = (readHead(root)?.seq ?? 0) + 1;
  if (!session && seq % 50 !== 0) return { drafts, session };
  const files = mismatchedHooks(root);
  if (files.length === 0) return { drafts, session };
  const reason = files.map((file) => tamperText(file)).join(' ');
  const warning: EventDraft = {
    v: 1,
    agent: drafts[0]?.agent ?? 'claude-code',
    sessionId: drafts[0]?.sessionId ?? '',
    cwd: root,
    kind: 'tamper_warning',
    reason,
  };
  return { drafts: [warning, ...drafts], message: tamperText(files[0] ?? ''), session };
}

/**
 * Record the event. Claude pre-tool calls also decide, snapshot, and maybe print a deny or an ask.
 * Exit 0 and no decision JSON on an internal error, unless a fail-closed rule had already matched.
 */
export async function runHook(agent: string, io: Io): Promise<number> {
  const startedAt = Date.now();
  if (agent !== 'claude' && agent !== 'cursor') return 0;
  let store = storeFor(agent, undefined, io);
  const held: Held = {};
  try {
    const text = await (io.readStdin ?? readStdin)();
    if (text.trim().length === 0) return 0;
    const event = agent === 'cursor' ? agents.cursor.parse(text, io.env) : agents.claude.parse(text, io.env);
    if (!event) {
      note(store, agent, 'unparseable hook input');
      return 0;
    }
    store = storeFor(agent, event.raw, io);
    try {
      maybePurge(store);
    } catch {
      // A purge failure must not drop the event.
    }
    const acted = agent === 'cursor'
      ? actCursor(event, store, now(), held, { startedAt })
      : act(agent, event, store, now(), held, { startedAt });
    const recorded = tamperDrafts(store, acted.drafts);
    appendEvents(recorded.drafts, { root: store });
    const stdout = withMessage(acted.stdout, recorded.message, recorded.session, agent);
    if (stdout.length > 0) io.stdout.write(stdout);
    return acted.exitCode;
  } catch {
    const denied = denyIfClosed(held);
    if (denied.length > 0) io.stdout.write(denied);
    note(store, agent, 'internal error');
    return 0;
  }
}
