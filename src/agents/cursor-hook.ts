import { agents, type AgentEvent } from '@peritumai/seatbelt';
import { reverseSnapshot } from '../core/reverse-edit.js';
import type { SnapshotIO } from '../core/trash.js';
import { finishDecision, hookName, type Acted, type Held } from './act.js';
import { toDraft } from './bridge.js';

const DIRECT = new Set(['beforeShellExecution', 'beforeMCPExecution', 'beforeReadFile']);

function decides(event: AgentEvent): boolean {
  const name = hookName(event);
  if (DIRECT.has(name)) return true;
  if (name !== 'preToolUse') return false;
  const tool = (event.tool ?? '').toLowerCase();
  return tool === 'write' || tool === 'delete';
}

/**
 * Cursor brakes use Seatbelt's `decide` and `agents.cursor.respond`.
 * `beforeSubmitPrompt`, `stop`, and the other recording hooks print nothing.
 */
export function actCursor(event: AgentEvent, root: string, at: Date, held?: Held, shot?: SnapshotIO): Acted {
  const draft = toDraft(event, at);
  if (decides(event)) return finishDecision(draft, event, root, at, held, shot, agents.cursor.respond);
  if (hookName(event) === 'afterFileEdit') {
    const saved = reverseSnapshot(root, event, draft, at);
    return { drafts: saved ? [saved, draft] : [draft], stdout: '', exitCode: 0 };
  }
  return { drafts: [draft], stdout: '', exitCode: 0 };
}
