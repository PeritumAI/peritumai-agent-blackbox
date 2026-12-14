import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeCodeVersion } from '@peritumai/seatbelt';
import { planClaudeSettings } from '../agents/claude-install.js';
import { missingClaudeText, olderClaudeText } from '../agents/claude-note.js';
import type { ParsedArgs } from '../args.js';
import { ensureStore, errorCode } from '../core/files.js';
import { hashFile, writeFingerprints } from '../core/fingerprint.js';
import { projectRoot } from '../core/paths.js';
import type { Io } from '../io.js';
import { confirm } from '../ui/ask.js';
import { unifiedDiff } from '../ui/diff.js';

const BLOCKED = new Set(['@peritumai/blackbox', '@peritumai/seatbelt']);

function packageName(root: string): string | undefined {
  try {
    const parsed = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { name?: unknown };
    return typeof parsed.name === 'string' ? parsed.name : undefined;
  } catch {
    return undefined;
  }
}

function homeDir(env: NodeJS.ProcessEnv): string {
  if (process.platform === 'win32' && env.USERPROFILE) return env.USERPROFILE;
  if (env.HOME && env.HOME.length > 0) return env.HOME;
  return os.homedir();
}

function settingsFile(root: string, user: boolean, env: NodeJS.ProcessEnv): string {
  if (user) return path.join(homeDir(env), '.claude', 'settings.json');
  return path.join(root, '.claude', 'settings.json');
}

function seatbeltCli(): string {
  const entry = fileURLToPath(import.meta.resolve('@peritumai/seatbelt'));
  return path.join(path.dirname(entry), 'cli.js');
}

function runningCli(): string {
  const arg = process.argv[1] ?? '';
  if (arg.endsWith('cli.js') || arg.endsWith('cli.mjs')) return path.resolve(arg);
  return fileURLToPath(import.meta.url);
}

function readText(file: string): { text: string } | { error: string } {
  try {
    return { text: readFileSync(file, 'utf8') };
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { text: '' };
    return { error: `Black Box: could not read ${file}.` };
  }
}

function ensureIgnore(root: string): void {
  const file = path.join(root, '.gitignore');
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    text = '';
  }
  if (text.split(/\r?\n/).some((line) => line.trim() === '.blackbox/' || line.trim() === '.blackbox')) return;
  const next = text.length === 0 ? '.blackbox/\n' : text.endsWith('\n') ? `${text}.blackbox/\n` : `${text}\n.blackbox/\n`;
  writeFileSync(file, next);
}

/** Install Claude Code hooks. Refuses this repo and the Seatbelt repo. Cursor waits for Phase 5. */
export async function runInit(
  parsed: ParsedArgs,
  io: Io,
  versionDeps?: Parameters<typeof claudeCodeVersion>[0],
): Promise<number> {
  const root = projectRoot(io.cwd);
  const name = packageName(root);
  if (name && BLOCKED.has(name)) {
    io.stderr.write(`Black Box will not install hooks into the ${name} repository.\n`);
    return 1;
  }
  if (parsed.flags.cursor === true) {
    io.stderr.write('blackbox init --cursor is not available yet.\n');
    return 1;
  }
  if (parsed.flags.claude !== true) {
    io.stderr.write('Black Box: pass --claude to install hooks.\n');
    return 1;
  }
  const version = await claudeCodeVersion(versionDeps);
  if (version.found && !version.ok) {
    io.stderr.write(`${olderClaudeText(version.version)}\n`);
    if (parsed.flags.force !== true) return 1;
  } else if (!version.found) {
    io.stdout.write(`${missingClaudeText()}\n`);
  }
  const file = settingsFile(root, parsed.flags.user === true, io.env);
  const current = readText(file);
  if ('error' in current) {
    io.stderr.write(`${current.error}\n`);
    return 1;
  }
  const plan = planClaudeSettings(current.text, {
    nodePath: process.execPath,
    cliPath: runningCli(),
    seatbeltCli: seatbeltCli(),
    strict: parsed.flags.strict === true,
  });
  if (!plan.ok) {
    io.stderr.write(`${plan.error}\n`);
    return 1;
  }
  if (!plan.changed) {
    ensureStore(root);
    ensureIgnore(root);
    const hash = hashFile(file);
    if (hash) writeFingerprints(root, [{ file, sha256: hash }]);
    io.stdout.write('Black Box: hooks already match.\n');
    return 0;
  }
  io.stdout.write(
    `Black Box will add hooks to ${file} so it can record what the agent does and stop the most dangerous commands. Nothing leaves this computer. Review the changes below.\n`,
  );
  if (plan.replacedSeatbelt) io.stdout.write(`Replacing Seatbelt's hook entries in ${file}.\n`);
  io.stdout.write(unifiedDiff(file, plan.before, plan.after));
  if (!confirm(io, 'Apply these changes?', parsed.flags.yes === true)) {
    io.stderr.write('Black Box: no changes written.\n');
    return 1;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, plan.after);
  ensureStore(root);
  ensureIgnore(root);
  const hash = hashFile(file);
  if (hash) writeFingerprints(root, [{ file, sha256: hash }]);
  io.stdout.write(`Black Box: hooks installed in ${file}.\n`);
  return 0;
}
