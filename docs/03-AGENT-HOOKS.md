# Agent hook formats

> The adapters live in **`@peritumai/seatbelt`** (`agents.claude`, `agents.cursor`, more later) and parse every event; Black Box uses them and installs **all** events below (Seatbelt alone installs only pre-action hooks). `blackbox init` replaces Seatbelt's hook entries if present. Keep this file in sync with Seatbelt's copy.

**Written from memory on 2026-12-01. Verify against the official docs on day 1 of the build** (Claude Code: docs.claude.com → Claude Code → Hooks; Cursor: cursor.com/docs → Hooks). Where they differ, follow the official docs and update this file.

## 1. Claude Code

### Configuration (`.claude/settings.json`, project; or `~/.claude/settings.json`, user)
```json
{
  "hooks": {
    "SessionStart":     [{ "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "PreToolUse":       [{ "matcher": "*", "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "PostToolUse":      [{ "matcher": "*", "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "Stop":             [{ "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "SubagentStop":     [{ "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }],
    "SessionEnd":       [{ "hooks": [{ "type": "command", "command": "<CLI> hook claude", "timeout": 10 }] }]
  }
}
```
- `<CLI>` = absolute path to node + absolute path to `dist/cli.js` (fast; avoids `npx` startup). `init` resolves both; on Windows quote paths.
- `init` **merges** into existing hooks (never removes the user's other hooks) and marks ours so `uninstall` can find them (command contains `@peritumai/blackbox`; Seatbelt's entries — command contains `@peritumai/seatbelt` — are replaced).

### Input (stdin JSON, common fields)
`session_id`, `transcript_path`, `cwd`, `hook_event_name`, plus per event:
- `PreToolUse`: `tool_name` (e.g. `Bash`, `Write`, `Edit`, `MultiEdit`, `Read`, `Glob`, `Grep`, `WebFetch`, `WebSearch`, `Task`, `mcp__server__tool`), `tool_input` (Bash: `{command, description?, timeout?}`; Write: `{file_path, content}`; Edit: `{file_path, old_string, new_string, replace_all?}`; MultiEdit: `{file_path, edits[]}`; Read: `{file_path}`).
- `PostToolUse`: same + `tool_response`.
- `UserPromptSubmit`: `prompt`.
- `SessionStart`: `source` (startup/resume/clear/compact). `SessionEnd`: `reason`.

### Output (PreToolUse decision)
Exit 0 and print JSON:
```json
{ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "Seatbelt rule SB-RM-OUTSIDE: deleting files outside the project is blocked. Ask the user to do it themselves if it's really needed." } }
```
- `permissionDecision`: `allow` (skips the permission prompt — **we never return allow**; we stay silent instead so the user's normal permission settings apply), `ask` (forces the confirmation prompt), `deny` (blocks; reason is shown to the model).
- Fallback: exit code 2 + reason on stderr = block.
- Other events: exit 0, no output (recording only).

## 2. Cursor

### Configuration (`.cursor/hooks.json`, project; or `~/.cursor/hooks.json`, user)
```json
{
  "version": 1,
  "hooks": {
    "beforeSubmitPrompt":   [{ "command": "<CLI> hook cursor" }],
    "beforeShellExecution": [{ "command": "<CLI> hook cursor" }],
    "beforeMCPExecution":   [{ "command": "<CLI> hook cursor" }],
    "beforeReadFile":       [{ "command": "<CLI> hook cursor" }],
    "afterFileEdit":        [{ "command": "<CLI> hook cursor" }],
    "stop":                 [{ "command": "<CLI> hook cursor" }]
  }
}
```

### Input (stdin JSON)
Common: `conversation_id`, `generation_id`, `hook_event_name`, `workspace_roots`. Per event: `beforeShellExecution` → `command`, `cwd`; `beforeMCPExecution` → `tool_name`, `tool_input`; `beforeReadFile` → `file_path`, `content`; `afterFileEdit` → `file_path`, `edits: [{old_string, new_string}]`; `beforeSubmitPrompt` → `prompt`, `attachments`; `stop` → `status`.

### Output (before* events)
```json
{ "permission": "deny", "userMessage": "Seatbelt blocked: git push --force to main.", "agentMessage": "Blocked by Seatbelt rule SB-GIT-FORCE-MAIN. Ask the user to push manually." }
```
`permission`: `allow` | `deny` | `ask`. For `beforeReadFile` deny/allow only (check). For silent recording return `{"permission":"allow"}` — check whether Cursor treats a missing response as allow.

### Cursor limits to design around
- No "before file edit" hook (check) → we can't snapshot before an edit. `afterFileEdit` gives the edits, so store a **reverse patch** (new→old) in trash as `kind: 'reverse-edit'`, restorable by applying it.
- Map `conversation_id` → `sessionId`.

## 3. Later agents (check in April)
Codex CLI, Gemini CLI, Windsurf, Cline/Roo Code, GitHub Copilot agent mode: check which expose pre-execution hooks with block ability. Add one adapter per agent in `src/agents/`.
