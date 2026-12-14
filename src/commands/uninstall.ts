import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planClaudeRemoval } from '../agents/claude-install.js';
import { cursorHooksFile, planCursorRemoval } from '../agents/cursor-install.js';
import type { ParsedArgs } from '../args.js';
import { errorCode } from '../core/files.js';
import { projectRoot } from '../core/paths.js';
import { removeStore } from '../core/trash-maintain.js';
import type { Io } from '../io.js';
import { confirm } from '../ui/ask.js';
import { unifiedDiff } from '../ui/diff.js';

function homeDir(env: NodeJS.ProcessEnv): string {
  if (process.platform === 'win32' && env.USERPROFILE) return env.USERPROFILE;
  if (env.HOME && env.HOME.length > 0) return env.HOME;
  return os.homedir();
}

function settingsFile(root: string): string {
  return path.join(root, '.claude', 'settings.json');
}

function userSettings(env: NodeJS.ProcessEnv): string {
  return path.join(homeDir(env), '.claude', 'settings.json');
}

function readText(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return '';
    return '';
  }
}

function applyFile(file: string, before: string, after: string, io: Io, yes: boolean): boolean {
  if (before === after) return true;
  io.stdout.write(unifiedDiff(file, before, after));
  if (!confirm(io, 'Apply these changes?', yes)) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, after);
  return true;
}

/** Remove Black Box's hook entries. `--purge` also deletes `.blackbox/` after a second confirmation. */
export function runUninstall(parsed: ParsedArgs, io: Io): number {
  const root = projectRoot(io.cwd);
  const yes = parsed.flags.yes === true;
  const files = [settingsFile(root), userSettings(io.env), cursorHooksFile(root, false, io.env), cursorHooksFile(root, true, io.env)];
  let changed = false;
  for (const file of files) {
    const current = readText(file);
    if (current.length === 0) continue;
    const plan = file.endsWith(`${path.sep}.cursor${path.sep}hooks.json`) ? planCursorRemoval(current) : planClaudeRemoval(current);
    if (!plan.ok) {
      io.stderr.write(`${plan.error}\n`);
      return 1;
    }
    if (!plan.changed) continue;
    changed = true;
    if (!applyFile(file, plan.before, plan.after, io, yes)) return 1;
  }
  if (!changed) io.stdout.write('Black Box: no hooks to remove.\n');
  else io.stdout.write('Black Box: hooks removed.\n');
  if (parsed.flags.purge !== true) return 0;
  if (!confirm(io, 'Delete .blackbox/ and the local log and trash?', yes)) return changed ? 0 : 1;
  removeStore(root);
  io.stdout.write('Black Box: deleted .blackbox/.\n');
  return 0;
}
