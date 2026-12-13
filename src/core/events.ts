export type BlackBoxAgent = 'claude-code' | 'cursor';

export type Kind =
  | 'session_start'
  | 'session_end'
  | 'prompt'
  | 'pre_tool'
  | 'post_tool'
  | 'stop'
  | 'subagent_stop'
  | 'decision'
  | 'snapshot'
  | 'restore'
  | 'tamper_warning'
  | 'blackbox_error'
  | 'notification'
  | 'compact';

export type DecisionName = 'allow' | 'ask' | 'deny';

/** What is stored. `seq` is arrival order. `raw` is never a field. */
export interface BlackBoxEvent {
  v: 1;
  seq: number;
  ts: string;
  agent: BlackBoxAgent;
  sessionId: string;
  cwd: string;
  kind: Kind;
  hookEvent?: string;
  tool?: string;
  input?: unknown;
  output?: { ok: boolean; summary?: string };
  decision?: DecisionName;
  ruleId?: string;
  reason?: string;
  snapshotIds?: string[];
  prompt?: string;
  masked?: string[];
  prevHash: string;
  hash: string;
}

/** An event before the chain assigns `seq`, `prevHash` and `hash`. */
export interface EventDraft {
  v: 1;
  ts?: string;
  agent: BlackBoxAgent;
  sessionId: string;
  cwd: string;
  kind: Kind;
  hookEvent?: string;
  tool?: string;
  input?: unknown;
  output?: { ok: boolean; summary?: string };
  decision?: DecisionName;
  ruleId?: string;
  reason?: string;
  snapshotIds?: string[];
  prompt?: string;
  masked?: string[];
}

export interface Head {
  seq: number;
  hash: string;
  file: string;
}

export const GENESIS = '0'.repeat(64);

export const KINDS: readonly Kind[] = [
  'session_start',
  'session_end',
  'prompt',
  'pre_tool',
  'post_tool',
  'stop',
  'subagent_stop',
  'decision',
  'snapshot',
  'restore',
  'tamper_warning',
  'blackbox_error',
  'notification',
  'compact',
];
