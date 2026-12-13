import os from 'node:os';
import path from 'node:path';
import { findProjectRoot } from '@peritumai/seatbelt';

/** Directory that contains the project, or `cwd` when there is none. Does not start a process. */
export function projectRoot(cwd: string): string {
  return findProjectRoot(cwd);
}

function libFor(input: string): path.PlatformPath {
  if (input.includes('\\') || /^[A-Za-z]:/.test(input)) return path.win32;
  return path.posix;
}

function joinUnder(root: string, ...parts: string[]): string {
  return libFor(root).join(root, ...parts);
}

export function blackboxDir(root: string): string {
  return joinUnder(root, '.blackbox');
}

export function configPath(root: string): string {
  return joinUnder(root, '.blackbox', 'config.json');
}

export function logDir(root: string): string {
  return joinUnder(root, '.blackbox', 'log');
}

export function headPath(root: string): string {
  return joinUnder(root, '.blackbox', 'log', 'HEAD');
}

export function trashDir(root: string): string {
  return joinUnder(root, '.blackbox', 'trash');
}

export function pendingDir(root: string): string {
  return joinUnder(root, '.blackbox', 'pending');
}

export function reportsDir(root: string): string {
  return joinUnder(root, '.blackbox', 'reports');
}

export function lockPath(root: string): string {
  return joinUnder(root, '.blackbox', 'lock');
}

export function tempDir(): string {
  return os.tmpdir();
}

export function userConfigDir(opts?: {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  home?: string;
}): string {
  const platform = opts?.platform ?? process.platform;
  const env = opts?.env ?? process.env;
  const home = opts?.home ?? os.homedir();
  if (platform === 'win32') {
    const base = env.APPDATA && env.APPDATA.length > 0 ? env.APPDATA : path.win32.join(home, 'AppData', 'Roaming');
    return path.win32.join(base, 'peritumai-blackbox');
  }
  return path.posix.join(home, '.config', 'peritumai-blackbox');
}

export function userConfigPath(dir?: string): string {
  const base = dir ?? userConfigDir();
  return libFor(base).join(base, 'config.json');
}
