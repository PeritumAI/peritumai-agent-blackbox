import { readFileSync } from 'node:fs';
import bundled from '../../content/blackbox-defaults.json' with { type: 'json' };
import { configPath, userConfigPath } from './paths.js';

const KEYS = [
  'trashRetentionDays',
  'trashMaxBytes',
  'snapshotMaxFileBytes',
  'snapshotMaxDirFiles',
  'snapshotMaxDirBytes',
  'snapshotBudgetMs',
  'lockWaitMs',
  'staleLockMs',
  'maxInputChars',
  'maxOutputChars',
] as const;

export type SettingKey = (typeof KEYS)[number];
export type BlackBoxSettings = Record<SettingKey, number>;

export interface LoadedConfig {
  settings: BlackBoxSettings;
  warnings: string[];
}

function baseline(): BlackBoxSettings {
  const source = bundled.defaults;
  const settings = {} as BlackBoxSettings;
  for (const key of KEYS) {
    const value = source[key];
    if (typeof value !== 'number') throw new Error(`Black Box defaults are missing ${key}`);
    settings[key] = value;
  }
  return settings;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') return error.code;
  return undefined;
}

function take(source: Record<string, unknown>, file: string, warnings: string[]): Partial<BlackBoxSettings> {
  const out: Partial<BlackBoxSettings> = {};
  for (const key of KEYS) {
    if (!Object.hasOwn(source, key)) continue;
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else warnings.push(`Black Box skipped ${file} field ${key}: expected a number`);
  }
  return out;
}

function fromParsed(parsed: unknown, file: string, warnings: string[]): Partial<BlackBoxSettings> | undefined {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    warnings.push(`Black Box skipped ${file}: expected an object`);
    return undefined;
  }
  const record = parsed as Record<string, unknown>;
  const out: Partial<BlackBoxSettings> = {};
  const wrapped = record.defaults;
  if (typeof wrapped === 'object' && wrapped !== null && !Array.isArray(wrapped)) {
    Object.assign(out, take(wrapped as Record<string, unknown>, file, warnings));
  }
  Object.assign(out, take(record, file, warnings));
  return out;
}

function readLayer(file: string, warnings: string[]): Partial<BlackBoxSettings> | undefined {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    warnings.push(`Black Box could not read ${file}`);
    return undefined;
  }
  try {
    return fromParsed(JSON.parse(text) as unknown, file, warnings);
  } catch {
    warnings.push(`Black Box skipped ${file}: not JSON`);
    return undefined;
  }
}

function apply(settings: BlackBoxSettings, layer: Partial<BlackBoxSettings> | undefined): void {
  if (!layer) return;
  for (const key of KEYS) {
    const value = layer[key];
    if (value !== undefined) settings[key] = value;
  }
}

/** Black Box settings only. Brake rules stay in Seatbelt's `loadRules`. */
export function loadConfig(opts: { projectRoot: string; userConfigFile?: string }): LoadedConfig {
  const warnings: string[] = [];
  const settings = baseline();
  apply(settings, readLayer(opts.userConfigFile ?? userConfigPath(), warnings));
  apply(settings, readLayer(configPath(opts.projectRoot), warnings));
  settings.snapshotBudgetMs = Math.min(7000, Math.max(0, settings.snapshotBudgetMs));
  return { settings, warnings };
}
