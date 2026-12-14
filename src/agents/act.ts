import { agents, currentBranch, decide, loadRules, type AgentEvent, type Decision, type RuleSet } from '@peritumai/seatbelt';
import type { EventDraft } from '../core/events.js';
import { snapshotTargets, type Saved, type SnapshotIO } from '../core/trash.js';
import { toDraft } from './bridge.js';

const DECIDE = new Set(['PreToolUse', 'PreSkillShellCommand']);

export interface Held {
  decision?: Decision;
  rules?: RuleSet;
  event?: AgentEvent;
}

export interface Acted {
  drafts: EventDraft[];
  stdout: string;
  exitCode: number;
}

export function hookName(event: AgentEvent): string {
  if (typeof event.raw !== 'object' || event.raw === null || Array.isArray(event.raw)) return '';
  const name = (event.raw as { hook_event_name?: unknown }).hook_event_name;
  return typeof name === 'string' ? name : '';
}

function savedLine(shot: Saved): string {
  if (shot.failed && shot.skipped === 'time-budget') {
    return `Black Box could not save ${shot.path} to the trash: over the time limit. Nothing was copied.`;
  }
  if (shot.failed && shot.skipped === 'too-large') {
    return `Black Box could not save ${shot.path} to the trash: too large. Nothing was copied.`;
  }
  if (shot.skipped) return `Black Box skipped ${shot.path}: ${shot.skipped}.`;
  return `Black Box saved ${shot.path} to the 7-day trash (${shot.id}).`;
}

/** Decide, snapshot, then let the agent adapter print the deny or ask. */
export function finishDecision(
  draft: EventDraft,
  event: AgentEvent,
  root: string,
  at: Date,
  held: Held | undefined,
  shot: SnapshotIO | undefined,
  respond: (decision: Decision, event?: AgentEvent) => { stdout: string; exitCode: number },
): Acted {
  const name = hookName(event);
  const rules = loadRules({ projectRoot: root });
  const ctx = { projectRoot: root, branch: () => currentBranch(root), blackBox: true as const };
  let decision = decide(event, rules, ctx);
  if (held) {
    held.decision = decision;
    held.rules = rules;
    held.event = event;
  }
  let shots: Saved[] = [];
  if (decision.snapshotTargets.length > 0 && decision.decision !== 'deny') {
    shots = snapshotTargets(root, decision.snapshotTargets, event.sessionId, at, shot);
    if (shots.some((item) => item.failed)) decision = decide(event, rules, { ...ctx, snapshotFailed: true });
  }
  if (held) held.decision = decision;
  const ids = shots.map((item) => item.id).filter((id) => id.length > 0);
  const tool: EventDraft = {
    ...draft,
    ...(decision.decision === 'none' ? {} : { decision: decision.decision }),
    ...(decision.ruleIds[0] ? { ruleId: decision.ruleIds[0] } : {}),
    ...(decision.reasons.length > 0 ? { reason: decision.reasons.join(' ') } : {}),
    ...(ids.length > 0 ? { snapshotIds: ids } : {}),
  };
  const snapshots: EventDraft[] = shots
    .filter((item) => item.id.length > 0 || item.skipped === 'time-budget')
    .map((item) => ({
      v: 1 as const,
      ...(draft.ts ? { ts: draft.ts } : {}),
      agent: draft.agent,
      sessionId: draft.sessionId,
      cwd: draft.cwd,
      kind: 'snapshot' as const,
      hookEvent: name,
      ...(draft.tool ? { tool: draft.tool } : {}),
      ...(decision.ruleIds[0] ? { ruleId: decision.ruleIds[0] } : {}),
      reason: savedLine(item),
      ...(item.id.length > 0 ? { snapshotIds: [item.id] } : {}),
      input: {
        path: item.path,
        ...(item.sha256 ? { sha256: item.sha256 } : {}),
        ...(item.skipped ? { skipped: item.skipped } : {}),
        ...(item.failed && item.skipped ? { failed: true } : {}),
      },
    }));
  const response = respond(decision, event);
  return { drafts: [...snapshots, tool], stdout: response.stdout, exitCode: response.exitCode };
}

/** Decide and snapshot Claude pre-tool events. Every other event is recorded with no stdout. */
export function act(agent: string, event: AgentEvent, root: string, at: Date, held?: Held, shot?: SnapshotIO): Acted {
  const draft = toDraft(event, at);
  const name = hookName(event);
  if (agent !== 'claude' || !DECIDE.has(name)) return { drafts: [draft], stdout: '', exitCode: 0 };
  return finishDecision(draft, event, root, at, held, shot, agents.claude.respond);
}

export function denyIfClosed(held: Held): string {
  const rules = held.rules;
  const decision = held.decision;
  const event = held.event;
  if (!rules || !decision || !event) return '';
  const closed = rules.rules.some((rule) => rule.failClosed === true && decision.ruleIds.includes(rule.id));
  if (!closed) return '';
  const denied: Decision = {
    ...decision,
    decision: 'deny',
    snapshotTargets: [],
    reasons: decision.reasons.length > 0 ? decision.reasons : ['Black Box hit an internal error on a fail-closed rule, so this was blocked.'],
  };
  const respond = event.agent === 'cursor' ? agents.cursor.respond : agents.claude.respond;
  return respond(denied, event).stdout;
}
