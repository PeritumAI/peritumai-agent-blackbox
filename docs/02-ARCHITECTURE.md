# Architecture

## 1. The pipeline (one hook call)
```mermaid
flowchart LR
  A[Agent fires hook] -->|JSON on stdin| B[blackbox hook claude|cursor]
  B --> N[Normalise → BlackBoxEvent]
  N --> R{Pre-action event?}
  R -->|yes| E[seatbelt.decide with blackBox true]
  E -->|snapshotTargets| T[Copy targets to trash]
  T --> D[Respond allow / ask / deny / none]
  E --> D
  R -->|no| D0[Record only]
  D --> M[Mask secrets]
  D0 --> M
  M --> L[Lock → append in arrival order → unlock]
  L --> O[Deny or ask JSON, or empty stdout]
```
- Hook body: median under 80 ms on a 10,000-event log (in process: `decide`, `maskDeep`, the lock, the append, a small snapshot). Report the spawned-process median and p95 beside it. Do not promise that process is under 80 ms. A hook call without a snapshot returns inside 1 s. A call that snapshots may take up to the snapshot budget (default 4 s, at most 7 s). Do not retry a compile cache. On Claude Code, recording-only hooks are `"async": true`, so the agent waits only on `PreToolUse`, `PreSkillShellCommand`, `SessionStart` and `SessionEnd`.
- `seq` is arrival order. Do not sort the chain by `ts`. `ts` is when the hook process started. `log` and the report follow `seq`.
- Read config once per call (small JSON); no scanning of the whole log (chain head is kept in `.blackbox/log/HEAD`).
- If the lock can't be taken within 2 s → write the event to `.blackbox/pending/<ts>-<pid>.json`, print nothing, exit 0. The next successful call drains `pending/` first (that queue only, sorted by ts).

## 2. Files on disk (per project)
```
.blackbox/
  config.json            trash, lock, truncation, installedHooks fingerprint
  log/
    2027-04-03.jsonl     one event per line, hash-chained across files
    HEAD                 {"seq": 1234, "hash": "…", "file": "2027-04-03.jsonl"}
  trash/
    index.jsonl          one line per trash item (id, ts, kind, originalPath, sha256, size, sessionId, eventSeq)
    blobs/<sha256>       file contents, deduplicated
    patches/<id>.patch   git diff for destructive git commands
  pending/               events written while the lock was busy
  lock                   lock file (pid + ts)
  reports/               generated HTML reports
```
- `.blackbox/` added to `.gitignore` by `init`. Permissions 0700/0600 where supported.
- Brake rules: Seatbelt's `loadRules` (its defaults → user → project `.seatbelt/config.json`). Overrides live there, not in `.blackbox/config.json`. A project may loosen `ask` → `allow` for a rule id; loosening a `deny` requires `"override": "deny-to-ask"` with a reason (logged). `RuleSet.loosened` lists those changes.
- Black Box settings: `content/blackbox-defaults.json` → user config (`%APPDATA%/peritumai-blackbox/config.json` on Windows, `~/.config/peritumai-blackbox/config.json` elsewhere) → `.blackbox/config.json` (trash, lock, truncation).

## 3. Data model
```ts
type Agent = 'claude-code' | 'cursor';
type Kind = 'session_start' | 'session_end' | 'prompt' | 'pre_tool' | 'post_tool' | 'stop' | 'subagent_stop'
  | 'decision' | 'snapshot' | 'restore' | 'tamper_warning' | 'blackbox_error' | 'notification' | 'compact';
type Decision = 'allow' | 'ask' | 'deny';

interface BlackBoxEvent {
  v: 1;
  seq: number;                 // monotonically increasing across all files
  ts: string;                  // ISO with ms, UTC
  agent: Agent; sessionId: string; cwd: string;
  kind: Kind;
  hookEvent?: string;         // agent's own event name (raw.hook_event_name); many names share one kind
  tool?: string;               // Bash, PowerShell, Monitor, Write, Edit, Read, WebFetch, mcp__x__y, shell, file_edit…
                               // MultiEdit is not in the current Claude reference. An older client may still send it; Seatbelt treats it as an edit.
  input?: unknown;             // masked + truncated (strings > 4,000 chars cut with a marker)
  output?: { ok: boolean; summary?: string };   // post_tool: masked + truncated (2,000 chars)
  decision?: Decision; ruleId?: string; reason?: string;
  snapshotIds?: string[];
  prompt?: string;             // masked + truncated (4,000)
  masked?: string[];           // ids of mask rules that fired
  prevHash: string;            // hex; genesis = 64 zeros
  hash: string;                // sha256(prevHash + canonicalJson(event without hash))
}
```

## 4. CLI commands
| Command | Does |
|---|---|
| `blackbox init [--claude] [--cursor] [--user] [--yes] [--strict]` | Install hooks (project scope by default; `--user` = global agent config), create `.blackbox/`, update `.gitignore`, record a fingerprint (sha256) of the hook config. Shows a diff and asks unless `--yes`. `--strict`: Claude `"onFailure": "block"` on sync entries only; Cursor `"failClosed": true`. Default omits both. |
| `blackbox hook <agent> [event]` | Called by the agent. Reads stdin, runs the pipeline. Never interactive. |
| `blackbox log [--session id] [--since 2h] [--only blocked,asked] [--json]` | Timeline in terminal. |
| `blackbox verify [--quiet]` | Verify the whole chain; exit 1 on failure. |
| `blackbox report [--session id | --since …] [--out file.html] [--open]` | HTML incident report. |
| `blackbox trash list | show <id> | restore <id> [--to path] [--force] | purge [--older 7d]` | Trash management. |
| `blackbox rules list | test "<command>" [--tool Bash]` | Show rules / dry-run a decision. |
| `blackbox status` | Health check incl. tamper check of hook config vs fingerprint. |
| `blackbox anchor` | Print `seq`, `hash`, time — for an external anchor. |
| `blackbox uninstall [--purge]` | Remove hooks (diff + confirm); `--purge` also deletes `.blackbox/`. |

## 5. Tamper checks
- On every `session_start` and every 50th event: compare the agent hook config's sha256 with the fingerprint from `init`. Mismatch → `tamper_warning` event + a one-line warning to the user (via the agent's user-visible message field where available).
- Rule `SB-TAMPER-*` denies agent writes/edits to `.blackbox/**`, `.claude/settings*.json`, `.cursor/hooks.json`, and shell commands that touch them (`rm`, `mv`, `>` redirect, `sed -i`, `git checkout --` on them).
- `blackbox verify` detects edited, deleted or reordered events. It cannot detect a full rewrite by someone with access to the machine → `anchor` and Pro signed timestamps.

## 6. Retention
- Log: kept until the user deletes it (configurable `logRetentionDays`, default none).
- Trash: 7 days (`trashRetentionDays`), max 1 GB (`trashMaxBytes`); purge runs opportunistically at most once per hour during hook calls (cheap check of a timestamp file), oldest first.
