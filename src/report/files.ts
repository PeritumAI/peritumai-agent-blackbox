import type { BlackBoxEvent } from '../core/events.js';
import type { TrashItem } from '../core/trash-store.js';

export interface ChangedFile {
  path: string;
  written: number;
  edited: number;
  ids: string[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const WRITE = new Set(['write']);
const EDIT = new Set(['edit', 'multiedit']);

/**
 * One row per path. A row is a snapshot that copied bytes, or a completed
 * Write, Edit, or MultiEdit. Pre-tool events and denied events are not rows.
 */
export function changedFiles(events: BlackBoxEvent[], trash: TrashItem[]): ChangedFile[] {
  const byId = new Map(trash.map((item) => [item.id, item.originalPath]));
  const rows = new Map<string, ChangedFile>();
  const rowFor = (filePath: string): ChangedFile => {
    const found = rows.get(filePath);
    if (found) return found;
    const created: ChangedFile = { path: filePath, written: 0, edited: 0, ids: [] };
    rows.set(filePath, created);
    return created;
  };
  for (const event of events) {
    if (event.decision === 'deny') continue;
    if (event.kind === 'snapshot') {
      const input = record(event.input);
      if (typeof input?.skipped === 'string') continue;
      const ids = (event.snapshotIds ?? []).filter((id) => id.length > 0);
      if (ids.length === 0) continue;
      const filePath = text(input?.path) || text(input?.file_path) || byId.get(ids[0] ?? '') || '';
      if (!filePath) continue;
      const row = rowFor(filePath);
      for (const id of ids) if (!row.ids.includes(id)) row.ids.push(id);
      continue;
    }
    if (event.kind !== 'post_tool') continue;
    const filePath = text(record(event.input)?.file_path);
    if (!filePath) continue;
    const tool = (event.tool ?? '').toLowerCase();
    if (WRITE.has(tool)) rowFor(filePath).written += 1;
    else if (EDIT.has(tool)) rowFor(filePath).edited += 1;
  }
  return [...rows.values()];
}
