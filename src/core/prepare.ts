import { maskDeep } from '@peritumai/seatbelt';
import { truncateString } from './canonical.js';
import type { BlackBoxSettings } from './config.js';
import type { EventDraft } from './events.js';

/** Longer than any secret pattern, so a secret that crosses the stored limit is still masked whole. */
const MASK_SLACK = 4096;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface Sliced {
  value: unknown;
  extra: unknown;
}

/** Hard cut before masking. `extra` is how many characters were removed past the slack window. */
function sliceDeep(value: unknown, limit: number): Sliced {
  const window = limit + MASK_SLACK;
  if (typeof value === 'string') {
    if (value.length <= window) return { value, extra: 0 };
    return { value: value.slice(0, window), extra: value.length - window };
  }
  if (Array.isArray(value)) {
    const parts = value.map((item) => sliceDeep(item, limit));
    return { value: parts.map((part) => part.value), extra: parts.map((part) => part.extra) };
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const part = sliceDeep(value[key], limit);
      out[key] = part.value;
      extra[key] = part.extra;
    }
    return { value: out, extra };
  }
  return { value, extra: 0 };
}

function asNumber(extra: unknown): number {
  return typeof extra === 'number' ? extra : 0;
}

/**
 * Characters past `limit` that masking left untouched. A secret split by the
 * first cut sits in that tail. Dropping it keeps the fragment out of the log
 * even when an earlier replacement pulls the tail forward.
 */
function unmatchedTail(masked: string, sliced: string, limit: number): number {
  if (masked === sliced || sliced.length <= limit) return 0;
  const overlap = sliced.slice(limit);
  let suffix = 0;
  const max = Math.min(masked.length, overlap.length);
  while (suffix < max && masked.charAt(masked.length - 1 - suffix) === overlap.charAt(overlap.length - 1 - suffix)) {
    suffix += 1;
  }
  return suffix;
}

function finishString(masked: string, sliced: string, limit: number, extra: number): string {
  const drop = unmatchedTail(masked, sliced, limit);
  const body = drop > 0 ? masked.slice(0, masked.length - drop) : masked;
  return truncateString(body, limit, extra + drop);
}

function finishDeep(masked: unknown, sliced: unknown, extra: unknown, limit: number): unknown {
  if (typeof masked === 'string' && typeof sliced === 'string') return finishString(masked, sliced, limit, asNumber(extra));
  if (Array.isArray(masked) && Array.isArray(sliced)) {
    const extras = Array.isArray(extra) ? extra : [];
    return masked.map((item, index) => finishDeep(item, sliced[index], extras[index], limit));
  }
  if (isRecord(masked) && isRecord(sliced)) {
    const extras = isRecord(extra) ? extra : {};
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(masked)) out[key] = finishDeep(masked[key], sliced[key], extras[key], limit);
    return out;
  }
  return masked;
}

function textField(masked: unknown, sliced: Sliced | undefined, limit: number): string | undefined {
  if (!sliced || typeof masked !== 'string' || typeof sliced.value !== 'string') return undefined;
  return finishString(masked, sliced.value, limit, asNumber(sliced.extra));
}

/**
 * Cut, then one `maskDeep` call, then truncate. A second mask would double-mask.
 * The hash covers this prepared draft, which is what gets written.
 */
export function prepareDraft(draft: EventDraft, settings: BlackBoxSettings, clock: () => Date): EventDraft {
  const input = sliceDeep(draft.input, settings.maxInputChars);
  const prompt = typeof draft.prompt === 'string' ? sliceDeep(draft.prompt, settings.maxInputChars) : undefined;
  const reason = typeof draft.reason === 'string' ? sliceDeep(draft.reason, settings.maxInputChars) : undefined;
  const summary = typeof draft.output?.summary === 'string' ? sliceDeep(draft.output.summary, settings.maxOutputChars) : undefined;
  const masked = maskDeep({
    input: input.value,
    prompt: prompt?.value,
    reason: reason?.value,
    summary: summary?.value,
  });
  const value = bundleOf(masked.value);
  const doneInput = finishDeep(value.input, input.value, input.extra, settings.maxInputChars);
  const donePrompt = textField(value.prompt, prompt, settings.maxInputChars);
  const doneReason = textField(value.reason, reason, settings.maxInputChars);
  const doneSummary = textField(value.summary, summary, settings.maxOutputChars);
  const output = draft.output
    ? { ok: draft.output.ok, ...(typeof doneSummary === 'string' && doneSummary.length > 0 ? { summary: doneSummary } : {}) }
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
    ...(doneInput !== undefined ? { input: doneInput } : {}),
    ...(typeof donePrompt === 'string' ? { prompt: donePrompt } : {}),
    ...(output ? { output } : {}),
    ...(draft.decision ? { decision: draft.decision } : {}),
    ...(draft.ruleId ? { ruleId: draft.ruleId } : {}),
    ...(typeof doneReason === 'string' ? { reason: doneReason } : {}),
    ...(draft.snapshotIds && draft.snapshotIds.length > 0 ? { snapshotIds: draft.snapshotIds } : {}),
    ...(fired.length > 0 ? { masked: fired } : {}),
  };
}
