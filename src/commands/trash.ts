import { loadConfig } from '../core/config.js';
import { now } from '../core/clock.js';
import { projectRoot } from '../core/paths.js';
import { purgeTrash, restoreTrash } from '../core/trash-maintain.js';
import { readTrash, type TrashItem } from '../core/trash-store.js';
import type { ParsedArgs } from '../args.js';
import type { Io } from '../io.js';

function olderMs(value: string | undefined, fallbackDays: number): number | undefined {
  if (value === undefined) return fallbackDays * 86_400_000;
  const match = /^(\d+)(m|h|d)$/.exec(value.trim());
  if (!match?.[1] || !match[2]) return undefined;
  const count = Number(match[1]);
  const unit = match[2] === 'm' ? 60_000 : match[2] === 'h' ? 3_600_000 : 86_400_000;
  return count * unit;
}

function row(item: TrashItem): string {
  const flag = item.skipped ? `\tskipped: ${item.skipped}` : '';
  return `${item.id}\t${item.kind}\t${item.ts}\t${item.size}\t${item.originalPath}${flag}\n`;
}

/** `list`, `show`, `restore`, and `purge`. File contents stay in the trash. */
export function runTrash(parsed: ParsedArgs, io: Io): number {
  const root = projectRoot(io.cwd);
  const action = parsed.command[1] ?? '';
  if (action === 'list') {
    const items = readTrash(root);
    if (items.length === 0) {
      io.stdout.write('Black Box: trash is empty.\n');
      return 0;
    }
    for (const item of items) io.stdout.write(row(item));
    return 0;
  }
  if (action === 'show') {
    const id = parsed.positionals[0] ?? '';
    const item = readTrash(root).find((rowItem) => rowItem.id === id);
    if (!item) {
      io.stderr.write(`Black Box: no trash item ${id}.\n`);
      return 1;
    }
    io.stdout.write(`${JSON.stringify(item, null, 2)}\n`);
    return 0;
  }
  if (action === 'restore') {
    const id = parsed.positionals[0] ?? '';
    const to = typeof parsed.flags.to === 'string' ? parsed.flags.to : undefined;
    const result = restoreTrash(root, id, { ...(to ? { to } : {}), force: parsed.flags.force === true, at: now() });
    if (!result.ok) {
      io.stderr.write(`Black Box: ${result.error}\n`);
      return 1;
    }
    io.stdout.write(`Black Box: restored ${id}.\n`);
    return 0;
  }
  if (action === 'purge') {
    const settings = loadConfig({ projectRoot: root }).settings;
    const text = typeof parsed.flags.older === 'string' ? parsed.flags.older : undefined;
    const ms = olderMs(text, settings.trashRetentionDays);
    if (ms === undefined) {
      io.stderr.write('Black Box: --older expects 30m, 2h, or 7d.\n');
      return 1;
    }
    const removed = purgeTrash(root, now(), ms, settings.trashMaxBytes);
    io.stdout.write(removed === 0 ? 'Black Box: nothing to purge.\n' : `Black Box: purged ${removed} trash item${removed === 1 ? '' : 's'}.\n`);
    return 0;
  }
  io.stderr.write('Black Box: trash expects list, show, restore, or purge.\n');
  return 1;
}
