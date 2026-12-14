# Agent hook formats

> **Black Box.** Synced from `../peritumai-agent-seatbelt/docs/03-AGENT-HOOKS.md` (verified 2026-12-10). That text wins on hook formats. Relative links below point at files in the Seatbelt repo.
>
> Seatbelt installs only pre-action hooks. Black Box uses the same adapters and records events. What `blackbox init` should install is the last section, not the Seatbelt examples. A hook entry we write must be recognisable to Seatbelt: the `command` or `args` text contains `@peritumai/blackbox` or `/peritumai-agent-blackbox/`.

## Verified formats (Seatbelt, 2026-12-10)

> **Seatbelt** installs only the pre-action hooks. The longer event lists below are what **Black Box** may record. Seatbelt's adapters still parse every event they claim, so Black Box can import them.

**Verified 2026-12-10** against the current official docs, and checked again the same day before Phase 3. The 2026-12-01 text was written from memory; where it disagreed with these pages, this file now follows the pages.

Phase 3 re-check of https://code.claude.com/docs/en/hooks: `Interrupt` is an event, so the list is 35. `EndConversation` tool calls do not fire `PreToolUse`. A matcher of `*` still matches every other tool, including `Monitor` (Claude Code v2.1.314+); with that matcher the hook receives Monitor's own input, and shell rules treat `tool_name` `Monitor` like `Bash`. `PreSkillShellCommand` can deny with the same `permissionDecision` JSON; Seatbelt still does not install it. Stdout counts as a decision only when it is one JSON object with nothing but whitespace around it. `init` leaves `onFailure` unset; `init --strict` writes `"onFailure": "block"`. The site describes exec form (`command` plus `args`, no shell). Retested on Claude Code 2.1.341 (2026-12-10, `npx`, not a global install): exec form spawns `node.exe` directly on Windows, including a path under `Program Files`, and the hook exits 0. `init` writes exec form on every platform. Claude Code 2.1.123 on this same machine ran that form through Git Bash and turned `C:\Program Files\...` into `C:Program`. The quoted forward-slash string is the fallback for that older build only.

| Surface | Official page | Checked |
|---|---|---|
| Claude Code | https://code.claude.com/docs/en/hooks and https://code.claude.com/docs/en/hooks-guide | 2026-12-10 |
| Grok Build Agents Window (this is the current target of `cursor.com/docs/hooks` and `cursor.com/docs/agent/hooks`; both return **308** to the next URL) | https://docs.grok.com/build/agents-window/hooks | 2026-12-10 |
| Same product, Claude-config compatibility | https://docs.grok.com/build/agents-window/reference/third-party-hooks (page says last updated 2026-11-23) | 2026-12-10 |
| Grok Build Terminal UI (a second hook surface; not the v1 Cursor adapter until the owner says so) | https://docs.grok.com/build/features/hooks (page says last updated 2026-12-08) | 2026-12-10 |

v1 still means **Claude Code** plus the **Agents Window** (project `.cursor/hooks.json`). The Terminal UI is documented in §3 so Phase 3 and Phase 4 do not assume one JSON shape fits every Grok Build surface.

## What changed since the 2026-12-01 draft

- Claude `permissionDecision` is still `allow` / `deny` / `ask`, plus `defer` (non-interactive `claude -p` only). Seatbelt never returns `allow` or `defer`. Exit 0 with no JSON still means "no decision": the user's normal permission flow applies. That part of the draft was right.
- Claude now has a separate **`PowerShell` tool**. On Windows without Git Bash it is the only shell tool; a `Bash`-only matcher never fires. Shell rules must run for `tool_name` `Bash` and `PowerShell`.
- Claude command hooks support exec form: `"command"` plus `"args"`. `init` uses it on every platform. Claude Code 2.1.341 on Windows spawns that form with no shell. Claude Code 2.1.123 did not: it ran the command through Git Bash, and a backslash in `C:\Program Files\...` was eaten (`C:Program`). The quoted forward-slash command is kept only as the fallback string for that older behaviour.
- Claude default command timeout is still **600 seconds**. A timed-out `PreToolUse` hook does **not** block unless `"onFailure": "block"` (Claude Code v2.1.295+). `"timeout": 10` stays. `init` leaves `onFailure` unset (a crash or a timeout does not stop the tool call). `init --strict` writes `"onFailure": "block"`. The example below omits it.
- Claude settings files are strict JSON. The hooks guide says trailing commas and comments are not allowed. `init` should refuse a file it cannot parse, and say so, rather than trying to keep comments.
- Claude's current built-in tool list includes `Bash`, `PowerShell`, `Edit`, `Write`, `Read`, `Glob`, `Grep`, `Agent`, `Workflow`, `WebFetch`, `WebSearch`, `AskUserQuestion`, `ExitPlanMode`, and MCP names `mcp__<server>__<tool>`. `Monitor` is a shell tool matched along with `Bash` (see the Phase 3 re-check). `EndConversation` does not fire `PreToolUse`. The reference does not list `MultiEdit`. `Edit` has `replace_all`. `NotebookEdit` still appears in matcher examples. `Agent` is the subagent tool. `@` file mentions do not fire `PreToolUse`. Shell commands injected while a skill loads fire `PreSkillShellCommand`, not `PreToolUse`.
- Agents Window response fields are **snake_case**: `user_message`, `agent_message`. The draft's `userMessage` / `agentMessage` is wrong for this surface.
- Agents Window permission hooks (`beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`, `beforeTabFileRead`, `subagentStart`, `preToolUse`): **invalid JSON blocks** the action even when `failClosed` is false. Empty stdout is "no output": the action proceeds unless `failClosed` is true. A crash, a timeout, or an exit code other than 0 or 2 also proceeds unless `failClosed` is true. The draft's community note ("malformed JSON lets the command run") is the opposite of the current permission-hook rule.
- `beforeShellExecution` and `beforeMCPExecution` accept `permission`: `allow` | `deny` | `ask`. `beforeReadFile` accepts only `allow` | `deny`. `preToolUse` accepts `ask` in the schema and **does not enforce it**. There is no separate "before file edit" event; `preToolUse` fires for `Write` and `Delete` before the tool runs, and `afterFileEdit` still fires after an edit.
- The Terminal UI is a different contract (`decision` / `reason`, camelCase stdin fields, fail-open on malformed output, 5-second default on `PreToolUse`). It also reads `.claude/settings.json` and `.cursor/hooks.json`.

## 1. Claude Code

### Configuration

Hook locations that Seatbelt's `init` / `uninstall` / fingerprint touch:

| Location | Scope |
|---|---|
| `.claude/settings.json` | This project; may be committed |
| `.claude/settings.local.json` | This project; Claude gitignores it when Claude writes a setting there |
| `~/.claude/settings.json` | All projects on this machine (`--user`) |

Managed policy, plugins, and skill/agent frontmatter also run hooks. Seatbelt does not edit those. Hook entries merge across user, project, and local files; they do not replace each other.

Seatbelt installs one `PreToolUse` handler. Omit `matcher`, or set `"*"`, so every tool is visible (`Bash`, `PowerShell`, `Edit`, `Write`, `Read`, MCP). Do not set `if`. Do not use `npx`.

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "C:\\Program Files\\nodejs\\node.exe",
            "args": ["C:\\path\\to\\dist\\cli.js", "hook", "claude"],
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

`init` writes exec form everywhere: `"command"` is `process.execPath` and `"args"` is the cli path, `hook`, `claude`. `shell` stays unset. On Claude Code 2.1.341 this starts `node.exe` with no shell, so spaces in `C:\Program Files\nodejs\node.exe` stay one path. Checked 2026-12-10 in a temp repo: the debug line was `PreToolUse:Bash [C:\Program Files\nodejs\node.exe …\dist\cli.js hook claude] finished with status 0`.

Shell form is what you get when `args` is omitted. The current docs say that string runs in Git Bash on Windows, and in PowerShell when Git Bash is not installed. A quoted path in PowerShell is not a command until the `&` call operator runs it. Confirmed on 2.1.341 with `"shell": "powershell"`: `"C:/…/node.exe" "…/cli.js" hook claude` finished with status 1, and the same string prefixed with `&` finished with status 0. Do not put `&` in the Git Bash string: there it backgrounds the process. `init` does not write either shell string. `windowsHookCommand` is the 2.1.123 Git Bash fallback. `windowsPowerShellHookCommand` is the PowerShell fallback.

`CLAUDE_CODE_GIT_BASH_PATH` is how Claude finds Git Bash when it is installed somewhere unexpected. Pointing it at a missing file on a machine that already has Git Bash did not switch the hook to PowerShell (the quoted string still exited 0). A machine with Git actually absent was not tested, because that would mean uninstalling Git.

`init` merges and never removes the user's other handlers. Mark ours so `uninstall` can find them: the `args` or `command` text contains `@peritumai/seatbelt` or the absolute `dist/cli.js` path. When Black Box is installed it replaces Seatbelt's entries (one hook call, same brakes). If those entries are already present, `init` prints "Black Box already includes Seatbelt's brakes" and stops.

### Input (stdin JSON)

Common fields include `session_id`, `transcript_path`, `cwd`, `hook_event_name`, and often `permission_mode` (`default`, `plan`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`). `prompt_id` is absent until the first user input. Subagent calls add `agent_id` and `agent_type`.

`PreToolUse` adds `tool_name`, `tool_input`, `tool_use_id`. For an MCP tool, `mcp_server` is `{ name, source }` on Claude Code v2.1.274+; trust `source`, not the name prefix.

Tool inputs the rules engine needs:

- `Bash` and `PowerShell`: `tool_input.command` (string), optional `description`, `timeout`, `run_in_background`. Same shape. Match both names.
- `Write`: `file_path`, `content`.
- `Edit`: `file_path`, `old_string`, `new_string`, `replace_all`.
- `Read`: `file_path`, optional `offset`, `limit`.
- MCP: `tool_name` like `mcp__server__tool`.

For `Write`, `Edit`, and `Read`, `file_path` is absolute. `~` and relative paths are expanded before the hook runs. On Windows the path uses backslashes even when the hook's shell shows `/c/project`. Compare with `path` APIs, not a forward-slash string prefix.

`PostToolUse` adds `tool_response`. `UserPromptSubmit` adds `prompt`. `SessionStart` adds `source` (`startup`, `resume`, `clear`, `compact`, `fork`). `SessionEnd` adds `reason`.

If `tool_name` is `MultiEdit`, keep treating it as an edit (older clients). The current reference lists `Edit` with `replace_all` instead.

### Output (`PreToolUse`)

Exit 0 and print one JSON object and nothing else:

```json
{ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "Seatbelt rule SB-RM-OUTSIDE: deleting outside the project is blocked. Ask the user to do it themselves if it is really needed." } }
```

| `permissionDecision` | Effect |
|---|---|
| `deny` | Tool call does not run. Reason is shown to the model. |
| `ask` | User confirmation prompt. In auto mode the classifier can still deny some calls before that prompt. |
| `allow` | Skips the normal permission prompt (deny rules and ask rules in the user's settings still apply). **Seatbelt never returns this.** |
| `defer` | Only for non-interactive `-p`, and only for a single tool call. Interactive sessions ignore it. **Seatbelt never returns this.** |

Exit 0 with no stdout, or with plain text, is success and **no decision**. The normal permission flow applies. Silence does not approve the call.

Exit 2 blocks a `PreToolUse` call. Stderr is the reason. Use this when a `failClosed` rule hits an internal error and we still have to deny. Any other exit code, invalid JSON, a failed start, or a timeout does **not** block, unless the handler sets `"onFailure": "block"`. With that set, those failures block the tool call (v2.1.295+). Invalid JSON on exit 0 is a non-blocking error when `onFailure` is unset.

When several `PreToolUse` hooks disagree, the order is `deny` > `defer` > `ask` > `allow`.

Other events Seatbelt parses and does not decide: exit 0, no stdout.

### Events (35)

Seatbelt installs `PreToolUse` only. The draft's Black Box set is `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`, `SessionEnd`. The other events, for the Black Box owner to accept or skip:

`Setup`, `InstructionsLoaded`, `UserPromptExpansion`, `PreSkillShellCommand`, `MessageDisplay`, `PermissionRequest`, `PostToolUseFailure`, `PostToolBatch`, `PermissionDenied`, `Notification`, `SubagentStart`, `TaskCreated`, `TaskCompleted`, `StopFailure`, `Interrupt`, `TeammateIdle`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Elicitation`, `ElicitationResult`.

The adapter maps `PreToolUse` and `PreSkillShellCommand` to `pre_tool`. Every other name maps onto `session_start`, `session_end`, `prompt`, `post_tool`, `stop`, `subagent_stop`, `notification`, or `compact`. `raw.hook_event_name` keeps the original name, including names that are not in this list yet. `FileChanged` runs after a watched file changes and cannot block the write.

## 2. Agents Window (v1 Cursor)

Configuration file: `.cursor/hooks.json` in the project, or `~/.cursor/hooks.json` for `--user`. `"version": 1` is required. Enterprise also uses macOS `/Library/Application Support/Cursor/hooks.json`, Linux/WSL `/etc/cursor/hooks.json`, and Windows `C:\ProgramData\Cursor\hooks.json`. Seatbelt does not edit enterprise or team dashboard hooks. Project and user hooks merge with them; `deny` beats `ask` beats `allow`. `user_message` and `agent_message` from several hooks are concatenated, so keep ours short.

There is no `args` array. `command` is one string. On Windows the desktop app runs that string with PowerShell and pipes the JSON in; a Node program reads stdin (a `.ps1` reads `$input`). The user's `beforeShellExecution` command is parsed as PowerShell on Windows and as a POSIX shell elsewhere. A Delete `preToolUse` path is not parsed as a shell string. Claude `Bash` stays Git Bash, including on Windows, so a backslash there is still an escape. A quoted path is not a command in PowerShell until `&` calls it, so `init` writes `& "C:/…/node.exe" "…/cli.js" hook cursor` on Windows and the quoted string without `&` on macOS and Linux. Set `"timeout": 10` (the documented default is "platform default", not a number). Leave `failClosed` unset. `init --strict` sets `"failClosed": true` on each Seatbelt entry. Unset means a crash, a timeout, a non-zero exit other than 2, or empty stdout lets the action through. Invalid JSON on a permission hook blocks even then, so stdout is either empty or one JSON object.

Phase 4 re-check of the Agents Window page on 2026-12-10: the event list is unchanged. `preToolUse` still accepts `ask` and does not enforce it. `beforeReadFile` is still `allow` | `deny` only. Cloud agents still defer `beforeMCPExecution` except on self-hosted workers. The Terminal UI page still says last updated 2026-12-08 and is still not a v1 adapter.

Phase 5 re-check on 2026-12-14. `https://cursor.com/docs/hooks` still returns the Agents Window page (the fetched page is [Agents Window hooks](https://docs.grok.com/build/agents-window/hooks)). The 21 event names are unchanged. There is still no `async` field, so recording-only Cursor hooks stay synchronous. A hook object may set `command`, `type` (`command` or `prompt`, default `command`), `timeout`, `loop_limit`, `failClosed`, and `matcher`. `loop_limit` defaults to 5 on `stop` and `subagentStop`. Black Box prints nothing from those hooks, so it does not send `followup_message`.

`sessionEnd.reason` is `completed`, `aborted`, `error`, `window_close`, or `user_close`. `sessionStart` is fire-and-forget. Its output is `env` and `additional_context`. The schema also accepts `continue` and `user_message`, and current callers do not enforce them. A tamper warning on `sessionStart` is sent as `additional_context` and `user_message`, not as Claude's `systemMessage`. Cloud agents defer `sessionStart`, `beforeMCPExecution`, and `afterMCPExecution` while they can still start read-only. `sessionEnd` does not run there. Cloud agent VMs do not load `~/.cursor/hooks.json`. Self-hosted workers run project command hooks, and on Enterprise they also run user hooks. `afterFileEdit`'s matcher is tested against `Write`. Black Box leaves that matcher unset so every agent edit is recorded.

```json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [{ "command": "& \"C:/Program Files/nodejs/node.exe\" \"C:/path/to/dist/cli.js\" hook cursor", "timeout": 10 }],
    "beforeMCPExecution": [{ "command": "& \"C:/Program Files/nodejs/node.exe\" \"C:/path/to/dist/cli.js\" hook cursor", "timeout": 10 }],
    "beforeReadFile": [{ "command": "& \"C:/Program Files/nodejs/node.exe\" \"C:/path/to/dist/cli.js\" hook cursor", "timeout": 10 }],
    "preToolUse": [{ "command": "& \"C:/Program Files/nodejs/node.exe\" \"C:/path/to/dist/cli.js\" hook cursor", "timeout": 10, "matcher": "^(Write|Delete)$" }]
  }
}
```

That is mapping B. The `&` is the Windows form. macOS and Linux omit it. `preToolUse` is limited to `Write` and `Delete` so a shell ask is not turned into a deny by the hook that cannot ask.

### Input

Every session hook gets `conversation_id` (map to `sessionId`), `generation_id`, `model`, `model_id`, `model_params`, `hook_event_name`, `cursor_version`, `workspace_roots`, `user_email` (may be null; do not write it to the log), `transcript_path`.

| Event | Extra fields |
|---|---|
| `beforeShellExecution` | `command` (string), `cwd`, `sandbox` (boolean) |
| `beforeMCPExecution` | `tool_name`, `tool_input` (**string** of JSON params), `mcp_server_name`; HTTP/SSE also `url` and `mcp_server_url`; stdio also `command` (the server launch string, not the tool call) |
| `beforeReadFile` | `file_path` (absolute), `content` (full file text — mask before any log line), `attachments` |
| `preToolUse` | `tool_name` (`Shell`, `Read`, `Write`, `Grep`, `Delete`, `Task`, or `MCP:<tool_name>`), `tool_input` (**object**), `tool_use_id`, `cwd`, `agent_message` |
| `afterFileEdit` | `file_path`, `edits`: `[{ old_string, new_string }]` |
| `beforeSubmitPrompt` | `prompt`, `attachments` |
| `stop` | `status` (`completed`, `aborted`, `error`), `loop_count` |

### Output

`beforeShellExecution` and `beforeMCPExecution`:

```json
{ "permission": "deny", "user_message": "Seatbelt blocked this command.", "agent_message": "Seatbelt rule SB-GIT-FORCE-MAIN: force-pushing to main is blocked. Push a branch and open a pull request, or ask the user to push." }
```

`permission` is `allow`, `deny`, or `ask`. Empty stdout (exit 0) lets the action through. That is the pass-through. The docs do not require `"permission": "allow"` for that, and a stray log line on stdout is invalid JSON, which **blocks**. Exit 2 is the same as `permission: "deny"`.

`beforeReadFile` output is only `permission` `allow` | `deny` plus optional `user_message`. There is no `ask`. A response that does not match the schema blocks the read, so printing `"permission": "ask"` here is not a soft failure: it is a schema miss and the read is blocked. Print `deny`, or print nothing to let the read through.

`preToolUse` output is `permission` `allow` | `deny`, optional `user_message`, `agent_message`, and `updated_input`. `ask` is in the schema and is not enforced.

`beforeSubmitPrompt` uses `continue` (boolean) and `user_message`, not `permission`. Seatbelt does not install it.

### Ask and file tools

| Hook | `ask` | When it fires |
|---|---|---|
| `beforeShellExecution` | yes | Shell commands |
| `beforeMCPExecution` | yes | MCP calls |
| `beforeReadFile` | no | Agent reads, including the file body |
| `preToolUse` | not enforced | Every tool, including `Write` and `Delete`, before it runs |
| `afterFileEdit` | no (too late to block) | After an edit; `edits` hold old and new text |

Owner mapping B (phase 0, applied in phase 4): `init --cursor` installs the three permission hooks plus `preToolUse` for `Write` and `Delete`. Where Cursor cannot ask (`beforeReadFile`, `preToolUse`), Seatbelt turns an ask into a deny and says why: "Seatbelt can't ask in Cursor for this action, so it was blocked. Run it yourself, or allow it in `.seatbelt/config.json`." Shell and MCP still ask. A read of `.env` is therefore blocked on this surface, not asked. Editing `.cursor/hooks.json` or `.claude/settings.json` with Write is denied by `SB-TAMPER-FILE`.

Grok Build also loads `.claude/settings.json` when Settings → Agents → Third-Party Imports is on (the default). `PreToolUse` maps to `preToolUse`, `Bash` maps to `Shell`, and `Edit` maps to `Write`. Both Claude's `hookSpecificOutput.permissionDecision` and the flat `permission` object are accepted on that path. `Glob` is not mapped. Because the mapped event is `preToolUse`, an `ask` from a Claude-format hook is the decision this surface does not enforce. `deny` and exit 2 still block. A developer who runs the Agents Window with only `init --claude` gets denies, and does not get asks.

### Agents Window events Seatbelt does not install

`sessionStart`, `sessionEnd`, `postToolUse`, `postToolUseFailure`, `subagentStart`, `subagentStop`, `afterShellExecution`, `afterMCPExecution`, `afterFileEdit`, `beforeSubmitPrompt`, `preCompact`, `stop`, `afterAgentResponse`, `afterAgentThought`, `beforeTabFileRead`, `afterTabFileEdit`, `workspaceOpen`.

`subagentStart` has no `ask` (`ask` is treated as `deny`). Tab hooks are inline completion, not the agent. Cloud agents run the project file's command hooks and do not load `~/.cursor/hooks.json`. `beforeMCPExecution` stays deferred while a cloud agent can still start in a read-only environment; it fires on self-hosted workers.

## 3. Terminal UI (not a v1 adapter yet)

Personal hooks: `~/.grok/hooks/*.json`. Project hooks: `<repo>/.grok/hooks/*.json`, and they do not run until the user grants `/hooks-trust` or launches with `--trust`. The same loader also reads `.claude/settings.json` and `.cursor/hooks.json`, including camelCase Agents Window event names.

Stdin uses camelCase `hookEventName`, `sessionId`, `cwd`, `workspaceRoot`, and for tools `toolName` and `toolInput`. The environment includes `GROK_HOOK_EVENT`, `GROK_HOOK_NAME`, `GROK_SESSION_ID`, `GROK_WORKSPACE_ROOT`.

A `PreToolUse` decision is `{ "decision": "deny", "reason": "..." }`. Exit 0 allows. Exit 2 denies. The page says only an explicit deny blocks. Timeouts, crashes, and malformed output fail open unless `"failClosed": true` (Claude's spelling of that is `"onFailure": "block"`). The default timeout for `PreToolUse` is **5 seconds**, not 600. The page does not describe `ask`.

A hook command installed for Claude Code or the Agents Window can be started by this surface with the other stdin shape. Claude's `permissionDecision` JSON is not the Terminal UI's `decision` object. Treat cross-surface braking as unsupported. The owner confirmed this adapter waits (Phase 6 or v1.1). Re-checked 2026-12-10: the page still does not describe `ask`.

Events listed: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionDenied`, `Stop`, `StopFailure`, `Notification`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`.

## 4. More agents

See `05-AGENTS-ROADMAP.md`. One adapter per agent. Each new one gets a section here with the source link and the date it was checked.

## Black Box install list

`blackbox init` replaces Seatbelt's pre-action entries when it finds them, says so, and writes one command that both brakes and records. It merges into the existing file and does not remove anyone else's hooks. It refuses a settings file that is not strict JSON and leaves that file unchanged.

Fail-open by default. Claude entries omit `onFailure`. Cursor entries omit `failClosed`. `blackbox init --strict` writes `"onFailure": "block"` on the sync Claude entries only (an async hook cannot block) and `"failClosed": true` on each Cursor entry. Timeout is 10 either way. A `failClosed` rule can still deny on an internal error when `--strict` is off. That is separate from the hook-level flag.

The Grok Build Terminal UI is not a v1 surface. Do not write `~/.grok/hooks/` or `<repo>/.grok/hooks/`.

### Command shape

Claude Code, every platform, exec form (no shell). `command` is `process.execPath`. `args` is the absolute path of `dist/cli.js`, then `hook`, then `claude`. `timeout` is 10. Do not write a quoted shell string and do not prefix `&`. Checked on Claude Code 2.1.341: this spawns `node.exe` directly, including a path under `Program Files`. Black Box adds `"async": true` on recording-only entries. Sync entries (no `async`): `PreToolUse`, `PreSkillShellCommand`, `SessionStart`, `SessionEnd`. An async hook runs in the background and cannot decide. `seq` is arrival order, so an async event can land just after the one that followed it. Do not sort the chain by `ts`. `ts` is when the hook process started.

The cli path has to contain `@peritumai/blackbox` (a normal npm install under `node_modules/@peritumai/blackbox/`) or `/peritumai-agent-blackbox/` (this repo). Seatbelt looks for those strings in `command` and in `args`, after turning backslashes into slashes. A copied cli that lives somewhere else is invisible to that check, so Seatbelt would install a second hook.

```json
{
  "type": "command",
  "command": "C:\\Program Files\\nodejs\\node.exe",
  "args": ["C:\\path\\to\\peritumai-agent-blackbox\\dist\\cli.js", "hook", "claude"],
  "timeout": 10
}
```

Cursor has no `args` array. `command` is one string. On Windows the Agents Window runs it in PowerShell, and a quoted path is not a command until `&` calls it: `& "C:/…/node.exe" "C:/…/cli.js" hook cursor`. On macOS and Linux, the same quoted string without `&`. `timeout` is 10. Do not put `&` in the non-Windows string.

`init` is idempotent: an entry that already matches the Black Box text is left in place, and missing events are added. Seatbelt's own entries (text `@peritumai/seatbelt` or `/peritumai-agent-seatbelt/dist/cli.js`, or Seatbelt's absolute cli path) are removed and the diff says they were replaced.

### How a hook call answers

`agents.claude.parse(stdin, env)` and `agents.cursor.parse(stdin, env)` return an event, or `null` when the stdin is not a hook payload. `null`, empty stdin, or a thrown error: exit 0 and print nothing. On Cursor, a permission hook treats invalid JSON as a block, so stdout is empty or one JSON object. Do not print a log line, a stack, or `"permission": "allow"`.

Call `decide` with `blackBox: true`. The decision is `allow`, `ask`, `deny`, or `none`. Snapshot paths come back on `snapshotTargets`, and only when that flag is set. There is no decision value `snapshot`.

Claude `PreToolUse` and `PreSkillShellCommand`: `agents.claude.respond(decision, event)`. `deny` and `ask` print `hookSpecificOutput`. `allow` and `none` print nothing, so the user's normal permission flow still applies. Pass the event so a `PreSkillShellCommand` deny keeps that name.

Cursor `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`, and `preToolUse`: `agents.cursor.respond(decision, event)`. Pass the event. Without it, Cursor uses the shell shape, an ask on a read stays an ask, and a schema miss blocks the read. Where Cursor cannot ask (`beforeReadFile`, `preToolUse`), Seatbelt's `respond` turns the ask into a deny and explains why. Shell and MCP still ask. Empty stdout is the pass-through.

Every other installed event is recording only: exit 0, no stdout. Do not call `respond` for those. `beforeSubmitPrompt` uses `continue`, not `permission`. `subagentStart` is a permission hook (invalid JSON blocks, and `ask` is treated as deny), so a recording hook prints nothing.

Do not write `AgentEvent.raw` into the log. Store `hookEvent` from `raw.hook_event_name`, because many names map onto one kind. On `beforeReadFile` the file body is still on `raw` even though `input` is only the path. Log the path and the size in bytes. Every Agents Window event can carry `user_email` on `raw`; do not store it. Mask `input`, `output`, and `prompt` with `maskDeep` before hashing.

### Claude Code (35 events)

Seatbelt installs `PreToolUse` only. Black Box installs 31 and skips 4. Each firing starts a Node process (on Windows, about 130–145 ms before our code runs), so a hook that fires on every message, every batch, or every file change is skipped. Recording-only rows are async. The four sync rows are marked below.

| Event | Proposal | Why |
|---|---|---|
| `SessionStart` | install, sync | Session boundary. The tamper check runs here, and the warning has to reach the user at once. Once per session. |
| `Setup` | install | Startup, same kind of record as the session boundary. Rare. |
| `InstructionsLoaded` | install | Which instruction files were loaded. Truncate and mask. Once per session. |
| `UserPromptSubmit` | install | The user prompt is the start of the incident story. Mask it. |
| `UserPromptExpansion` | install | `@` file mentions do not fire `PreToolUse`. This is the expanded prompt. |
| `PreToolUse` | install, sync | Brakes and snapshots. Matcher `*`, so `Bash`, `PowerShell`, and `Monitor` are all visible. Replaces Seatbelt's entry. |
| `PreSkillShellCommand` | install, sync | A shell command injected while a skill loads does not fire `PreToolUse`, and this event can deny. Same exec-form command. |
| `PermissionRequest` | install | Records that the user was asked, including asks that are not ours. |
| `PostToolUse` | install | Tool result. Truncate and mask. |
| `PostToolUseFailure` | install | A failed tool call belongs in the report. |
| `PostToolBatch` | skip | It fires once per batch with every `tool_response`, which `PostToolUse` already records one by one. Logging both doubles the log and adds no fact. |
| `PermissionDenied` | install | A denial, including Claude's own permission mode. |
| `Notification` | install | The log has this kind. Print nothing, so the hook does not cause another notification. |
| `SubagentStart` | install | Names the subagent. Pairs with `SubagentStop`. |
| `SubagentStop` | install | The subagent finished. |
| `TaskCreated` | install | Task id and title on the timeline. Rare next to tool calls. |
| `TaskCompleted` | install | Same. |
| `Stop` | install | End of a turn. |
| `StopFailure` | install | A turn that did not stop cleanly. |
| `Interrupt` | install | The user interrupted. Explains a session with no normal `Stop`. |
| `ConfigChange` | install | The settings changed. Sits next to the tamper check. |
| `CwdChanged` | install | Later paths are relative to cwd. Rare. |
| `DirectoryAdded` | install | A new workspace root changes what "inside the project" means. Rare. |
| `WorktreeCreate` | install | A worktree the agent created. |
| `WorktreeRemove` | install | A worktree removed. |
| `PreCompact` | install | Compaction drops context from the transcript. The log should show that it happened. |
| `PostCompact` | install | Compaction finished. |
| `PreModelSwitch` | install | Which model takes over. Rare. |
| `PostModelSwitch` | install | Same. |
| `Elicitation` | install | The agent asked the user through MCP elicitation. |
| `ElicitationResult` | install | What came back. Mask it. |
| `SessionEnd` | install, sync | Session boundary and reason. An async hook can be killed at teardown, and this event would be lost. |
| `MessageDisplay` | skip | Fires when text is shown. A process per message would dominate the wait, and the prompt plus the tool log already record the action. |
| `TeammateIdle` | skip | Agent-teams idle ping. It can repeat, and it is not needed to explain a single-user session. |
| `FileChanged` | skip | It runs after a watched file has already changed, so it cannot snapshot first, and it can fire for many files at once. `PostToolUse` and the trash cover agent writes. |

Tool events use a matcher group (`matcher` `*` plus a `hooks` array). Session and lifecycle events use a `hooks` array and no matcher. `EndConversation` does not fire `PreToolUse`; there is nothing to install for it.

### Agents Window (21 events)

Seatbelt installs four: `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`, and `preToolUse` with matcher `^(Write|Delete)$`. Black Box keeps those four and installs 14 more (18 total). Three stay uninstalled. `afterShellExecution` and `afterMCPExecution` are installed beside `postToolUse` for now; the owner's hand-try drops one if both carry the same facts. Checked again on 2026-12-14: the Agents Window page still has no `async` field, so these entries are not marked async.

| Event | Proposal | Why |
|---|---|---|
| `sessionStart` | install | Session boundary and the tamper check. Once. |
| `sessionEnd` | install | Session boundary. |
| `beforeSubmitPrompt` | install | The prompt. Recording only: print nothing. Do not send a `permission` object. |
| `beforeShellExecution` | install | Shell brakes. `ask` works. On Windows the command is PowerShell. |
| `beforeMCPExecution` | install | MCP brakes. `ask` works. Cloud agents defer this except on self-hosted workers. |
| `beforeReadFile` | install | Read brakes. There is no `ask`; Seatbelt denies instead. Log path and size in bytes only. |
| `preToolUse` | install | Matcher `^(Write|Delete)$` only. This is the point before a write or a delete, so snapshot here. Do not match `Shell`: `ask` is not enforced, and `respond` would turn that ask into a deny on top of `beforeShellExecution`. |
| `postToolUse` | install | Tool result. |
| `postToolUseFailure` | install | Failed tool. |
| `afterShellExecution` | install | Shell result. Phase 5 checks whether `postToolUse` already carried the same facts. |
| `afterMCPExecution` | install | MCP result. Same check. |
| `afterFileEdit` | install | Edits that are not `Write` or `Delete` have no before hook. Store `reverse-edit` from `edits`. |
| `subagentStart` | install | Recording only. It is a permission hook: print nothing. Do not decide here (`ask` would be treated as deny). |
| `subagentStop` | install | The subagent finished. |
| `preCompact` | install | Compaction. |
| `stop` | install | End of a turn. `status` is `completed`, `aborted`, or `error`. |
| `afterAgentResponse` | install | The visible answer. Truncate and mask. |
| `workspaceOpen` | install | Once per window. Workspace context. |
| `beforeTabFileRead` | skip | Inline tab completion, not the agent. The payload includes file content, it fires while typing, and invalid JSON would block the read. |
| `afterTabFileEdit` | skip | Tab completion edits, not the agent session. v1 does not snapshot them. |
| `afterAgentThought` | skip | Thinking chunks. High frequency and large. `afterAgentResponse` is the visible record. |

### Writes, deletes, and `reverse-edit`

`preToolUse` fires for `Write` and for `Delete` before the tool runs. For those two tools the snapshot happens first, then the tool runs.

- **Delete.** When `snapshotTargets` is non-empty (an inside-project delete the rules allow), copy the file (`file`) or the directory listing (`dir-manifest`) into the trash, then let the delete run. Restore copies the bytes back. A deny comes back with an empty `snapshotTargets` list. This path is not a reverse-edit.
- **Write of a file that already exists.** When `snapshotTargets` names that file, snapshot those bytes first (`file`), then the write runs. Restore puts that copy back.
- **Write of a new file.** There is nothing to snapshot. v1 does not record a "delete this new file" undo.
- **Any other edit** (a search-replace). There is still no before hook. `afterFileEdit` arrives with `edits[].old_string` and `new_string` after the file has changed. Trash kind `reverse-edit` stores the reverse patch. `trash restore` applies it and refuses if the file changed again, unless `--force`. `decide` never returns this kind; `SnapshotTarget.kind` is only `path` or `git-patch`.

If a `Write` also produces `afterFileEdit`, do not store a second `reverse-edit` for that same change. The pre-image snapshot is the copy that restores.

`reverse-edit` reads `edits` from the raw payload. The adapter's `input` for `afterFileEdit` is only `{ file_path }`.
