import os from 'node:os';
import path from 'node:path';
import { cursorHookCommand, isBlackBoxHook, isSeatbeltHook } from '@peritumai/seatbelt';
import { canonicalJson } from '../core/canonical.js';
import type { SettingsError, SettingsPlan } from './claude-install.js';

/** Installed Agents Window events, in the order from `docs/03-AGENT-HOOKS.md`. Three are skipped. */
export const CURSOR_HOOKS: { name: string; matcher?: string }[] = [
  { name: 'sessionStart' },
  { name: 'sessionEnd' },
  { name: 'beforeSubmitPrompt' },
  { name: 'beforeShellExecution' },
  { name: 'beforeMCPExecution' },
  { name: 'beforeReadFile' },
  { name: 'preToolUse', matcher: '^(Write|Delete)$' },
  { name: 'postToolUse' },
  { name: 'postToolUseFailure' },
  { name: 'afterShellExecution' },
  { name: 'afterMCPExecution' },
  { name: 'afterFileEdit' },
  { name: 'subagentStart' },
  { name: 'subagentStop' },
  { name: 'preCompact' },
  { name: 'stop' },
  { name: 'afterAgentResponse' },
  { name: 'workspaceOpen' },
];

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function homeDir(env: NodeJS.ProcessEnv): string {
  if (process.platform === 'win32' && env.USERPROFILE) return env.USERPROFILE;
  if (env.HOME && env.HOME.length > 0) return env.HOME;
  return os.homedir();
}

export function cursorHooksFile(root: string, user: boolean, env: NodeJS.ProcessEnv): string {
  if (user) return path.join(homeDir(env), '.cursor', 'hooks.json');
  return path.join(root, '.cursor', 'hooks.json');
}

function entry(nodePath: string, cliPath: string, spec: { matcher?: string }, strict: boolean): Record<string, unknown> {
  const hook: Record<string, unknown> = { command: cursorHookCommand(nodePath, cliPath), timeout: 10 };
  if (spec.matcher) hook.matcher = spec.matcher;
  if (strict) hook.failClosed = true;
  return hook;
}

function parseRoot(current: string): { ok: true; value: Record<string, unknown> } | SettingsError {
  if (current.trim().length === 0) return { ok: true, value: {} };
  try {
    const parsed: unknown = JSON.parse(current);
    const value = record(parsed);
    if (!value) return { ok: false, error: 'Black Box: the hooks file is not a JSON object, so it was left unchanged.' };
    return { ok: true, value };
  } catch {
    return { ok: false, error: 'Black Box: the hooks file is not strict JSON, so it was left unchanged.' };
  }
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
    if (isBlackBoxHook(item)) {
      if (!found) next.push(hook);
      found = true;
      continue;
    }
    next.push(item);
  }
  return { list: next, found, replaced };
}

export function planCursorSettings(
  current: string,
  opts: { nodePath: string; cliPath: string; seatbeltCli: string; strict: boolean },
): SettingsPlan | SettingsError {
  const parsed = parseRoot(current);
  if (!parsed.ok) return parsed;
  if (parsed.value.version !== undefined && parsed.value.version !== 1) {
    return {
      ok: false,
      error: `Black Box: the hooks file uses version ${String(parsed.value.version)}. Black Box writes version 1, so nothing was changed.`,
    };
  }
  const root = structuredClone(parsed.value);
  root.version = 1;
  const hooks = record(root.hooks) ?? {};
  root.hooks = hooks;
  let replacedSeatbelt = false;
  for (const spec of CURSOR_HOOKS) {
    const hook = entry(opts.nodePath, opts.cliPath, spec, opts.strict);
    const list = Array.isArray(hooks[spec.name]) ? (hooks[spec.name] as unknown[]) : [];
    const cleaned = cleanList(list, hook, opts.seatbeltCli);
    if (cleaned.replaced) replacedSeatbelt = true;
    hooks[spec.name] = cleaned.found ? cleaned.list : [...cleaned.list, hook];
  }
  const same = canonicalJson(parsed.value) === canonicalJson(root);
  const pretty = `${JSON.stringify(root, null, 2)}\n`;
  return { ok: true, before: current, after: same ? current : pretty, changed: !same, replacedSeatbelt };
}

export function planCursorRemoval(current: string): SettingsPlan | SettingsError {
  const parsed = parseRoot(current);
  if (!parsed.ok) return parsed;
  const root = structuredClone(parsed.value);
  const hooks = record(root.hooks);
  if (!hooks) return { ok: true, before: current, after: current, changed: false, replacedSeatbelt: false };
  for (const key of Object.keys(hooks)) {
    const list = hooks[key];
    if (!Array.isArray(list)) continue;
    const kept = list.filter((item) => !isBlackBoxHook(item));
    if (kept.length === 0) delete hooks[key];
    else hooks[key] = kept;
  }
  if (Object.keys(hooks).length === 0) delete root.hooks;
  const same = canonicalJson(parsed.value) === canonicalJson(root);
  const pretty = `${JSON.stringify(root, null, 2)}\n`;
  return { ok: true, before: current, after: same ? current : pretty, changed: !same, replacedSeatbelt: false };
}
