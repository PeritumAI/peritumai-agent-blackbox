import { claudeHookEntry, isBlackBoxHook, isSeatbeltHook } from '@peritumai/seatbelt';
import { canonicalJson } from '../core/canonical.js';

interface HookSpec {
  name: string;
  sync: boolean;
  matcher: boolean;
}

/** Installed Claude Code events, in the order from `docs/03-AGENT-HOOKS.md`. Four are skipped. */
export const CLAUDE_HOOKS: HookSpec[] = [
  { name: 'SessionStart', sync: true, matcher: false },
  { name: 'Setup', sync: false, matcher: false },
  { name: 'InstructionsLoaded', sync: false, matcher: false },
  { name: 'UserPromptSubmit', sync: false, matcher: false },
  { name: 'UserPromptExpansion', sync: false, matcher: false },
  { name: 'PreToolUse', sync: true, matcher: true },
  { name: 'PreSkillShellCommand', sync: true, matcher: true },
  { name: 'PermissionRequest', sync: false, matcher: true },
  { name: 'PostToolUse', sync: false, matcher: true },
  { name: 'PostToolUseFailure', sync: false, matcher: true },
  { name: 'PermissionDenied', sync: false, matcher: true },
  { name: 'Notification', sync: false, matcher: false },
  { name: 'SubagentStart', sync: false, matcher: false },
  { name: 'SubagentStop', sync: false, matcher: false },
  { name: 'TaskCreated', sync: false, matcher: false },
  { name: 'TaskCompleted', sync: false, matcher: false },
  { name: 'Stop', sync: false, matcher: false },
  { name: 'StopFailure', sync: false, matcher: false },
  { name: 'Interrupt', sync: false, matcher: false },
  { name: 'ConfigChange', sync: false, matcher: false },
  { name: 'CwdChanged', sync: false, matcher: false },
  { name: 'DirectoryAdded', sync: false, matcher: false },
  { name: 'WorktreeCreate', sync: false, matcher: false },
  { name: 'WorktreeRemove', sync: false, matcher: false },
  { name: 'PreCompact', sync: false, matcher: false },
  { name: 'PostCompact', sync: false, matcher: false },
  { name: 'PreModelSwitch', sync: false, matcher: false },
  { name: 'PostModelSwitch', sync: false, matcher: false },
  { name: 'Elicitation', sync: false, matcher: false },
  { name: 'ElicitationResult', sync: false, matcher: false },
  { name: 'SessionEnd', sync: true, matcher: false },
];

export interface SettingsPlan {
  ok: true;
  before: string;
  after: string;
  changed: boolean;
  replacedSeatbelt: boolean;
}

export interface SettingsError {
  ok: false;
  error: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function entry(nodePath: string, cliPath: string, spec: HookSpec, strict: boolean): Record<string, unknown> {
  const hook = claudeHookEntry(nodePath, cliPath, spec.sync && strict ? { strict: true } : undefined);
  if (!spec.sync) hook.async = true;
  return hook;
}

function group(spec: HookSpec, hook: Record<string, unknown>): Record<string, unknown> {
  return spec.matcher ? { matcher: '*', hooks: [hook] } : { hooks: [hook] };
}

function cleanList(
  list: unknown[],
  hook: Record<string, unknown>,
  seatbeltCli: string,
): { list: unknown[]; found: boolean; replaced: boolean } {
  const next: unknown[] = [];
  let found = false;
  let replaced = false;
  for (const item of list) {
    if (isSeatbeltHook(item, seatbeltCli)) {
      replaced = true;
      continue;
    }
    const body = record(item);
    if (!body) {
      next.push(item);
      continue;
    }
    if (!Array.isArray(body.hooks)) {
      if (isBlackBoxHook(body)) {
        found = true;
        next.push(hook);
      } else next.push(item);
      continue;
    }
    const hooks: unknown[] = [];
    for (const child of body.hooks) {
      if (isSeatbeltHook(child, seatbeltCli)) {
        replaced = true;
        continue;
      }
      if (isBlackBoxHook(child)) {
        found = true;
        hooks.push(hook);
      } else hooks.push(child);
    }
    if (hooks.length === 0) continue;
    next.push({ ...body, hooks });
  }
  return { list: next, found, replaced };
}

function parseRoot(current: string): { ok: true; value: Record<string, unknown> } | SettingsError {
  if (current.trim().length === 0) return { ok: true, value: {} };
  try {
    const parsed: unknown = JSON.parse(current);
    const value = record(parsed);
    if (!value) return { ok: false, error: 'Black Box: the settings file is not a JSON object, so it was left unchanged.' };
    return { ok: true, value };
  } catch {
    return { ok: false, error: 'Black Box: the settings file is not strict JSON, so it was left unchanged.' };
  }
}

export function planClaudeSettings(
  current: string,
  opts: { nodePath: string; cliPath: string; seatbeltCli: string; strict: boolean },
): SettingsPlan | SettingsError {
  const parsed = parseRoot(current);
  if (!parsed.ok) return parsed;
  const root = structuredClone(parsed.value);
  const hooks = record(root.hooks) ?? {};
  root.hooks = hooks;
  let replacedSeatbelt = false;
  for (const spec of CLAUDE_HOOKS) {
    const hook = entry(opts.nodePath, opts.cliPath, spec, opts.strict);
    const list = Array.isArray(hooks[spec.name]) ? (hooks[spec.name] as unknown[]) : [];
    const cleaned = cleanList(list, hook, opts.seatbeltCli);
    if (cleaned.replaced) replacedSeatbelt = true;
    const next = cleaned.found ? cleaned.list : [...cleaned.list, group(spec, hook)];
    hooks[spec.name] = next;
  }
  const same = canonicalJson(parsed.value) === canonicalJson(root);
  const pretty = `${JSON.stringify(root, null, 2)}\n`;
  return { ok: true, before: current, after: same ? current : pretty, changed: !same, replacedSeatbelt };
}

function withoutOurs(list: unknown[]): unknown[] {
  const next: unknown[] = [];
  for (const item of list) {
    if (isBlackBoxHook(item)) continue;
    const body = record(item);
    if (body && Array.isArray(body.hooks)) {
      const inner = body.hooks.filter((hook) => !isBlackBoxHook(hook));
      if (inner.length === 0) continue;
      next.push({ ...body, hooks: inner });
      continue;
    }
    next.push(item);
  }
  return next;
}

export function planClaudeRemoval(current: string): SettingsPlan | SettingsError {
  const parsed = parseRoot(current);
  if (!parsed.ok) return parsed;
  const root = structuredClone(parsed.value);
  const hooks = record(root.hooks);
  if (!hooks) return { ok: true, before: current, after: current, changed: false, replacedSeatbelt: false };
  for (const key of Object.keys(hooks)) {
    const list = hooks[key];
    if (!Array.isArray(list)) continue;
    const kept = withoutOurs(list);
    if (kept.length === 0) delete hooks[key];
    else hooks[key] = kept;
  }
  if (Object.keys(hooks).length === 0) delete root.hooks;
  const same = canonicalJson(parsed.value) === canonicalJson(root);
  const pretty = `${JSON.stringify(root, null, 2)}\n`;
  return { ok: true, before: current, after: same ? current : pretty, changed: !same, replacedSeatbelt: false };
}
