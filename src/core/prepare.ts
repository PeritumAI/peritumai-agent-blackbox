import { maskDeep } from '@peritumai/seatbelt';
import { truncateDeep } from './canonical.js';
import type { BlackBoxSettings } from './config.js';
import type { EventDraft } from './events.js';

interface Bundle {
  input?: unknown;
  prompt?: unknown;
  reason?: unknown;
  summary?: unknown;
}

function bundleOf(value: unknown): Bundle {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Bundle;
  return {};
}

/**
 * One `maskDeep` call, then truncation. A second mask would double-mask.
 * The hash covers this prepared draft, which is what gets written.
 */
export function prepareDraft(draft: EventDraft, settings: BlackBoxSettings, clock: () => Date): EventDraft {
  const masked = maskDeep({
    input: draft.input,
    prompt: draft.prompt,
    reason: draft.reason,
    summary: draft.output?.summary,
  });
  const value = bundleOf(masked.value);
  const input = truncateDeep(value.input, settings.maxInputChars);
  const prompt = typeof value.prompt === 'string' ? truncateDeep(value.prompt, settings.maxInputChars) : undefined;
  const reason = typeof value.reason === 'string' ? truncateDeep(value.reason, settings.maxInputChars) : undefined;
  const summary = typeof value.summary === 'string' ? truncateDeep(value.summary, settings.maxOutputChars) : undefined;
  const output = draft.output
    ? { ok: draft.output.ok, ...(typeof summary === 'string' && summary.length > 0 ? { summary } : {}) }
    : undefined;
  const fired = masked.firedRuleIds.filter((id, index) => masked.firedRuleIds.indexOf(id) === index);
  return {
    v: 1,
    ts: draft.ts && draft.ts.length > 0 ? draft.ts : clock().toISOString(),
    agent: draft.agent,
    sessionId: draft.sessionId,
    cwd: draft.cwd,
    kind: draft.kind,
    ...(draft.hookEvent ? { hookEvent: draft.hookEvent } : {}),
    ...(draft.tool ? { tool: draft.tool } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(typeof prompt === 'string' ? { prompt } : {}),
    ...(output ? { output } : {}),
    ...(draft.decision ? { decision: draft.decision } : {}),
    ...(draft.ruleId ? { ruleId: draft.ruleId } : {}),
    ...(typeof reason === 'string' ? { reason } : {}),
    ...(draft.snapshotIds && draft.snapshotIds.length > 0 ? { snapshotIds: draft.snapshotIds } : {}),
    ...(fired.length > 0 ? { masked: fired } : {}),
  };
}
