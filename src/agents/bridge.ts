import type { AgentEvent } from '@peritumai/seatbelt';
import { KINDS, type BlackBoxAgent, type EventDraft, type Kind } from '../core/events.js';

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function kindOf(value: string): Kind {
  return (KINDS as readonly string[]).includes(value) ? (value as Kind) : 'notification';
}

function agentOf(value: string): BlackBoxAgent {
  return value === 'cursor' ? 'cursor' : 'claude-code';
}

/** Drop `user_email`. It is on every Agents Window payload and is not stored. */
function stripEmail(value: unknown): unknown {
  const body = record(value);
  if (!body || !Object.hasOwn(body, 'user_email')) return value;
  const copy = { ...body };
  delete copy.user_email;
  return copy;
}

const EXTRA = ['source', 'status', 'title', 'agent_type', 'agent_id', 'model', 'message', 'text', 'directory'] as const;

function extras(raw: Record<string, unknown> | undefined): unknown {
  if (!raw) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of EXTRA) {
    const value = raw[key];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') out[key] = value;
  }
  if (typeof raw.command === 'string') out.command = raw.command;
  if (typeof raw.file_path === 'string') out.file_path = raw.file_path;
  return Object.keys(out).length > 0 ? out : undefined;
}

function inputOf(event: AgentEvent, raw: Record<string, unknown> | undefined, hookEvent: string | undefined): unknown {
  if (hookEvent === 'beforeReadFile') {
    const content = text(raw?.content) ?? '';
    const current = record(event.input);
    const filePath = text(current?.file_path) ?? text(raw?.file_path) ?? '';
    return { file_path: filePath, size: Buffer.byteLength(content, 'utf8') };
  }
  if (event.input !== undefined) return stripEmail(event.input);
  return extras(raw);
}

function outputOf(
  event: AgentEvent,
  raw: Record<string, unknown> | undefined,
  hookEvent: string | undefined,
): { ok: boolean; summary?: string } | undefined {
  const source = event.output !== undefined ? event.output : raw?.tool_response;
  if (source === undefined) return undefined;
  const failed = hookEvent === 'PostToolUseFailure' || hookEvent === 'postToolUseFailure' || hookEvent === 'StopFailure';
  const body = record(source);
  let ok = !failed;
  if (body && typeof body.ok === 'boolean') ok = body.ok;
  else if (failed) ok = false;
  const summary = typeof source === 'string' ? source : JSON.stringify(source);
  return summary.length > 0 ? { ok, summary } : { ok };
}

/** Normalised fields only. `raw` is read for the event name, a read size in bytes, and a tool response, then dropped. */
export function toDraft(event: AgentEvent, at: Date): EventDraft {
  const raw = record(event.raw);
  const hookEvent = text(raw?.hook_event_name);
  const prompt = text(event.prompt) ?? text(raw?.prompt);
  const input = inputOf(event, raw, hookEvent);
  const output = outputOf(event, raw, hookEvent);
  const endReason = hookEvent === 'SessionEnd' || hookEvent === 'sessionEnd' ? text(raw?.reason) : undefined;
  return {
    v: 1,
    ts: at.toISOString(),
    agent: agentOf(event.agent),
    sessionId: event.sessionId,
    cwd: event.cwd,
    kind: kindOf(event.kind),
    ...(hookEvent ? { hookEvent } : {}),
    ...(event.tool ? { tool: event.tool } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(prompt !== undefined ? { prompt } : {}),
    ...(output ? { output } : {}),
    ...(endReason !== undefined ? { reason: endReason } : {}),
  };
}
