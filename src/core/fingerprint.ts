import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { ensureStore, errorCode } from './files.js';
import { configPath } from './paths.js';

export interface Fingerprint {
  file: string;
  sha256: string;
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function hashFile(file: string): string | undefined {
  try {
    return sha256Text(readFileSync(file, 'utf8'));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    return undefined;
  }
}

function readConfig(root: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath(root), 'utf8'));
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // A missing config starts empty. Other keys are preserved when it parses.
  }
  return {};
}

export function readFingerprints(root: string): Fingerprint[] {
  const raw = readConfig(root).installedHooks;
  if (!Array.isArray(raw)) return [];
  const items: Fingerprint[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as { file?: unknown; sha256?: unknown };
    if (typeof row.file === 'string' && typeof row.sha256 === 'string') items.push({ file: row.file, sha256: row.sha256 });
  }
  return items;
}

export function writeFingerprints(root: string, items: Fingerprint[]): void {
  ensureStore(root);
  const current = readConfig(root);
  const kept = readFingerprints(root).filter((item) => !items.some((next) => next.file === item.file));
  current.installedHooks = [...kept, ...items];
  const file = configPath(root);
  writeFileSync(file, `${JSON.stringify(current, null, 2)}\n`, { mode: 0o600 });
}

/** Files whose bytes no longer match the hash stored at init. */
export function mismatchedHooks(root: string): string[] {
  const found: string[] = [];
  for (const item of readFingerprints(root)) {
    if (hashFile(item.file) !== item.sha256) found.push(item.file);
  }
  return found;
}

export function tamperText(file: string): string {
  return `Black Box: the agent's hook settings changed since \`blackbox init\` (${file}). If you didn't change them, run \`blackbox status\`.`;
}
