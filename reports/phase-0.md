Phase 0 — Preflight: done

Acceptance: ✓ Seatbelt 1.0.0, `npm test` 214 passed, `dist/` present · ✓ the exports named in `docs/06-BRAKES-FROM-SEATBELT.md` exist (`loadRules`, `decide`, `parseShell`, `maskDeep`, `agents.claude`, `agents.cursor`) · ✓ `docs/03-AGENT-HOOKS.md` synced from Seatbelt's verified hook doc, with an install/skip proposal for every Claude Code event (35) and every Agents Window event (21) · ✓ no code, no `package.json`, no `npm install` in this repo · ✓ no Black Box or Seatbelt hooks installed here
Commands: lint n/a · test n/a · build n/a · npm ls --prod: n/a · Seatbelt `npm test` ✓ (214)
Perf: n/a
Changed files: `docs/03-AGENT-HOOKS.md`, `reports/phase-0.md`
Seatbelt API used / missing: used none (no code this phase). Present and typed in `dist/index.d.ts`: `loadRules`, `decide`, `parseShell`, `maskDeep`, `agents`. Missing from that surface, and needed before `init`: hook-entry detectors, the Claude exec-form builder, `cursorHookCommand`, `findProjectRoot`, `currentBranch`. Details under "Not exported".
Deviations: `docs/03` is Seatbelt's verified text plus a Black Box install section. The other docs still describe the 2026-12-01 API; Phase 0 was not allowed to edit them. The table below is that gap. Seatbelt's `npm test` runs `npm run build` first, so it rewrote `dist/`; `dist/` is gitignored there and the Seatbelt work tree was clean afterwards. No Seatbelt source file was edited.
Questions for the owner: 1 speed wording · 2 accept the install/skip tables · 3 `PreSkillShellCommand` response name · 4 stay silent after a snapshot · 5 Seatbelt exports before Phase 3 init · 6 correct docs/01, 02, 05, 06 at the start of Phase 1 · 7 dev-dependency pins · 8 `init --strict` · 9 Cursor after-events that may duplicate `postToolUse`. Recommended answers are below.
Next: Phase 1 — waiting for "go".

## Precondition

Node v24.15.0. In `../peritumai-agent-seatbelt` (`@peritumai/seatbelt@1.0.0`): `dist/` already existed (`cli.js`, `index.js`, `index.d.ts`). `npm test` rebuilt and then ran Vitest: 19 files, 214 tests passed, 15.45 s. The public runtime exports are `agents`, `decide`, `loadRules`, `maskDeep`, `parseShell`. Built-in brake rules are still 29. The rules table is rows 1–67.

`decide(event, rules, ctx)` returns `decision: 'allow' | 'ask' | 'deny' | 'none'`, plus `ruleIds`, `reasons`, `snapshotTargets`, `targets`, and sometimes `onSnapshotFail` and `snapshotFailed`. `snapshotTargets` is filled for a snapshot rule only when `ctx.blackBox` is true. With the flag omitted, a snapshot-only match follows `defaults.snapshotWithoutBlackBox` (`"allow"`), which the code implements as decision `none` and an empty target list. A deny always comes back with an empty `snapshotTargets` list. `snapshot+ask` comes back as `ask` with targets, when `blackBox` is true.

Call shape for a pre-action event: `decide` with `blackBox: true`; if `snapshotTargets` is non-empty, snapshot; if a snapshot fails, call `decide` again with `snapshotFailed: true` and use that decision. `onSnapshotFail` omitted means `ask`. `SB-WRITE-SNAPSHOT` sets `none` (a failed edit snapshot does not ask or deny). The tamper rules set `deny`.

`agents.*.parse(stdin, env)` returns `null` when the stdin is not a hook payload. `agents.cursor.respond(decision, event)` needs the event; omit it and the shell shape is used. `agents.claude.respond` ignores the event and always writes `hookEventName: "PreToolUse"`.

## Hook doc

`docs/03-AGENT-HOOKS.md` now starts with a short Black Box banner, then Seatbelt's verified 2026-12-10 text unchanged, then "Black Box install list". The 2026-12-01 draft (single command string, camelCase Cursor fields, `MultiEdit` as a current tool, no before-write hook) is gone from that file.

Install proposals, each with a why, are in that section. Counts: Claude Code 32 install / 3 skip (`MessageDisplay`, `TeammateIdle`, `FileChanged`). Agents Window 18 install / 3 skip (`beforeTabFileRead`, `afterTabFileEdit`, `afterAgentThought`). Seatbelt itself installs one Claude hook (`PreToolUse`) and four Cursor hooks (`beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`, `preToolUse` matcher `^(Write|Delete)$`).

`reverse-edit` stays for edits that are not `Write` or `Delete`. `preToolUse` is a real before-action point for those two: snapshot `file` or `dir-manifest` from `snapshotTargets`, then let the tool run. A `Write` that also fires `afterFileEdit` does not get a second reverse-edit. `SnapshotTarget.kind` is `path` or `git-patch` only.

Hook lines we write must contain `@peritumai/blackbox` or `/peritumai-agent-blackbox/` in `command` or `args`. An npm path under `node_modules/@peritumai/blackbox/` and this repo's folder both match. A cli copied to some other directory does not.

## Where the other docs disagree

`docs/03` was the draft those rows describe. It is updated. These files were left as they are.

| Place | What it says | What the API or the verified hook doc says |
|---|---|---|
| `docs/01` brakes | `decide` returns `allow` / `ask` / `deny` / `snapshot`. Reading `.env` is listed with the other brakes as one outcome. | `decision` is `allow` / `ask` / `deny` / `none`. Snapshots are `snapshotTargets`, and only with `ctx.blackBox: true`. On Claude, `SB-READ-SECRETS` asks. On Agents Window `beforeReadFile` there is no ask, so the same rule is a deny and the message says why. |
| `docs/02` pipeline | The diagram branches on a `snapshot` decision, then a later allow/ask/deny. The tool comment lists `MultiEdit` and omits `PowerShell` and `Monitor`. The rules sentence sits beside `.blackbox/config.json`. | Snapshot first when `snapshotTargets.length > 0`, then respond with `allow`, `ask`, or `deny`. Current Claude tools include `PowerShell` and `Monitor` (both shell tools). `MultiEdit` is absent from the current reference; if an older client sends it, Seatbelt still treats it as an edit. Rule overrides load through `loadRules` from `.seatbelt/config.json`. `RuleSet.loosened` lists them. `.blackbox/config.json` is trash, lock, and truncation. |
| `docs/05` §4 masking | Black Box compiles the 21 Protect patterns, strips a leading `(?i)`, adds bearer / db-password / env-assignment masks, and uses the `u` flag. | `maskDeep` already returns `{ value, firedRuleIds }` and already includes those three extras. It compiles with the `d` flag, plus `i` when the pattern started with `(?i)`. Prompt 02 already says to call `maskDeep` and not write a masker. A second pass would double-mask. |
| `docs/05` §5 trash | Targets are found by parsing the command here (`rm`, redirects, `sed -i`) or from `Write` / `Edit` / `MultiEdit` input. `reverse-edit` is "the Cursor after-edit" path. Failed snapshots use `onSnapshotFail`, default `ask`. | Targets come from `Decision.snapshotTargets` (`path` or `git-patch`). Map a `path` to `file` or `dir-manifest` with `stat`. Build the git patch here. `reverse-edit` is only for an edit that had no `preToolUse`. `SB-WRITE-SNAPSHOT` sets `onSnapshotFail: "none"`. A deny has no targets. |
| `docs/06` | `decide` returns `deny` / `ask` / `snapshot` / `none`. Adapters "parse stdin" and "format deny/ask responses". "53-row test table". | Return type is above. `parse(stdin, env)` can be `null`. Cursor `respond(decision, event)` needs the event. The table is rows 1–67. The 29 rule ids are unchanged, so prompt 01's "29 rules" check still matches. |
| `prompts/01` paths | Project root via `git rev-parse --show-toplevel` with a 300 ms timeout. | Seatbelt dropped git processes in Phase 2. On Windows a process start is often 50–150 ms, and two of them blew the hook-body budget. Walk up to a `.git` directory or a `.git` file (`gitdir:`). `findProjectRoot` and `currentBranch` exist in Seatbelt and are not exported. |
| `prompts/03`, `prompts/05`, `CURSOR-INSTRUCTIONS` Phase 3 | `parse(stdin)` then `respond(decision)` with no event. Phase 3 also says to add "Black Box saved {target} to the 7-day trash…" on the agent response when the format allows a message. | Pass `process.env`. Pass the Cursor event into `respond`. Claude `PreToolUse` and Cursor permission hooks have no verified field for a non-blocking note on an allow. Empty stdout is the pass-through. On a Cursor permission hook, anything that is not empty or one JSON object blocks. |
| `prompts/05` | Respond with `{ permission, userMessage, agentMessage }`. Silence means `allow`. `afterFileEdit` is the snapshot for every edit (`reverse-edit`). | Agents Window fields are `user_message` and `agent_message`. Seatbelt never prints `"permission": "allow"`. `preToolUse` for `Write` and `Delete` is the before-action snapshot. `reverse-edit` remains for other edits. `ask` is not enforced on `preToolUse`, and `beforeReadFile` has no ask; `respond` turns those into deny when the event is passed. |
| `AGENTS.md`, `.cursor/rules/00-project.mdc` | An internal error exits 0 with **allow**. | Exit 0 and no stdout (no decision). Printing `allow` would skip the user's own permission prompt on Claude, and on Cursor a stray token is invalid JSON. `failClosed` rules still deny. `CURSOR-INSTRUCTIONS` §5 already says "no decision", which matches Seatbelt. |
| `docs/01`, `docs/02`, the prompts | Fail-open is described. `init --strict` is not. | Default: omit Claude `onFailure` and Cursor `failClosed`. `--strict` writes `"onFailure": "block"` and `"failClosed": true`. Invalid JSON on a Cursor permission hook blocks even when `failClosed` is unset. |
| `.cursor/rules/30-testing.mdc` | One integration test per decision type `deny`, `ask`, `snapshot`, `none`. Hook call on a 10,000-event log under 80 ms median. | Assert `decision` plus `snapshotTargets`. There is no decision value `snapshot`. The 80 ms figure is the in-process body; see Speed. |
| Speed lines: `docs/02`, `README`, `prompts/02`, `prompts/03`, `CURSOR-INSTRUCTIONS` §5 and §8 | "< 80 ms median per hook call" reads as the time the agent waits, including process start. | Seatbelt's hook body is about 2 ms. A spawned `node dist/cli.js hook` on this Windows machine was median 129.8 ms (p95 244 ms) in Seatbelt phase 3, and median 144.7 ms (p95 371 ms) in phase 4. Almost all of that is Node starting. Compile cache plus a smaller hook import did not improve the median and were dropped. |

Prompt 02's append budget (under 80 ms median on a 10,000-event log, in process) matches the body target. Prompt 01's rule count matches. Prompt 05's "do not log `beforeReadFile` content" matches; the extra hazard is that `raw` still holds `content` and `user_email`, so the log must store the normalised fields.

## Speed — how to state the target

State two numbers, and keep the 1 s ceiling.

1. **Hook body.** In-process work on a 10,000-event log: median under 80 ms. That budget is `decide`, `maskDeep`, the lock, the append, and a small snapshot. Seatbelt's body measured about 2.0–2.1 ms median.
2. **What the agent waits.** One OS process per firing. On Windows that was about 130–145 ms median before our extra work, almost all of it Node starting. Report that median and its p95 beside the body number. Do not promise the process is under 80 ms.
3. **Ceiling.** The hook returns inside 1 s in the worst case we control. Lock wait stays max 2 s, then write `pending/` and allow (empty stdout, exit 0).
4. **Do not retry** `module.enableCompileCache()` or splitting `dist/cli.js` for speed. Seatbelt measured both in phase 4; the spawned median went from 144.7 ms to 147.3 ms. They dropped both.
5. **Install list.** Each installed event that fires costs one process start. That is why `FileChanged`, `MessageDisplay`, tab hooks, and `afterAgentThought` are proposed skips. A normal tool turn is several processes (prompt, pre-tool, post-tool, stop) and will be felt. The body target does not remove that.

## Not exported

Seatbelt detects our entries by `@peritumai/blackbox` or `/peritumai-agent-blackbox/` in `command` or `args` (`isBlackBoxHook`). Our hook lines have to match that. The functions below exist in Seatbelt and are absent from `src/index.ts` / `dist/index.d.ts`. `agents.claude` also has `install` at runtime, but the public type erases it, and `planClaudeInstall` only adds `PreToolUse` and then stops when it sees any Black Box entry. Black Box should not call it.

| Need | Recommendation |
|---|---|
| `isSeatbeltHook(hook, cliPath)` and `isBlackBoxHook(hook)` | **Seatbelt export.** `init` has to find Seatbelt's lines to replace them, and find our own lines so a second `init` does not duplicate them. The needles have to stay identical in both products. |
| Claude exec-form object (`command` = `node.exe`, `args` = cli path + `hook` + `claude`, `timeout` 10, `onFailure: "block"` only with `--strict`) | **Seatbelt export** of the private builder. The 2.1.123 quoting bug and the PowerShell `&` bug were both "the string looked right". One builder keeps the next Claude change in one place. |
| `cursorHookCommand(nodePath, cliPath, platform)` | **Seatbelt export.** Windows needs `&` before the quoted path. macOS and Linux must not have `&` (it backgrounds the process). |
| `findProjectRoot`, `currentBranch` | **Seatbelt export.** Worktree `.git` files and "do not spawn git" were a reviewed fix. Prompt 01's `git rev-parse` would put that cost back on every hook call. |
| `claude.respond` sets `hookEventName` from the event | **Seatbelt change**, same function, not a new export. Today every deny is labeled `PreToolUse`. Needed if we install `PreSkillShellCommand` and want the deny to count. |
| Merging settings JSON, the event list, trash, the second `decide` after a failed snapshot, refusing non-JSON settings | **Black Box's own code.** Seatbelt's planner installs a different event set. Strict JSON is `JSON.parse` and a clear error. The event list is the table in `docs/03`. None of that is a copy of the rules engine, the shell parser, or the masker. |
| `CLAUDE_EVENTS` / `CURSOR_EVENTS` / `cursorActs` | **No export.** `parse` already maps names. Which events to install, and which `preToolUse` tools to decide, are written in `docs/03`. |

Phases 1 and 2 do not need the new exports. Phase 3 `init` does.

## Questions for the owner

1. **How should the speed target be worded?** Recommend the two-number statement in the Speed section: hook-body median under 80 ms on a 10,000-event log; report the spawned-process median beside it and do not promise that one is under 80 ms; keep the 1 s ceiling; do not retry the compile-cache experiment.

2. **Accept the install/skip tables in `docs/03`?** Recommend yes. 32 of 35 Claude events and 18 of 21 Agents Window events. The six skips are the ones that fire on every displayed message, every watched-file change, every tab completion, or every thought chunk. Each of those would start a Node process. Recording-only hooks print nothing.

3. **`PreSkillShellCommand`.** Recommend install it (skill shells never see `PreToolUse`). Recommend a Seatbelt change before Phase 3's Claude hook: `respond` writes `hookEventName` from the event for `PreToolUse` and `PreSkillShellCommand`. Until that ships, a deny on this hook is labeled `PreToolUse`, which Claude may ignore. Recording with empty stdout still works either way.

4. **Tell the agent when a snapshot was saved?** Recommend silence on `allow`. No verified Claude or Agents Window field carries a non-blocking message on an allowed call, and a Cursor permission hook blocks on invalid JSON. The restore id belongs in the log, `blackbox log`, and the report. `SB-WRITE-SNAPSHOT`'s own message already says the file was saved; `respond` does not print it for an allow.

5. **Seatbelt exports.** Recommend the owner add the four exports and the `respond` tweak in the table above, before Phase 3 `init`. Phases 1–2 can start without them. Recommend Black Box write its own settings merge and not paste Seatbelt's `claude-settings.ts` / `cursor-settings.ts`.

6. **Stale sentences in docs/01, 02, 05, and 06.** Recommend a short docs commit at the start of Phase 1, before code, covering the table above. Where a prompt disagrees with the synced hook doc or the real exports, follow the exports and `docs/03`. In particular: do not spawn `git rev-parse`; Cursor JSON is snake_case; silence is empty stdout; there is no decision value `snapshot`.

7. **Dev-dependency pins for Phase 1.** Recommend Seatbelt's pins: `typescript@6.0.3`, `tsup@9.0.0`, `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `@types/node@24.19.5`, `eslint@10.16.0`, `typescript-eslint@8.75.0`. Seatbelt's Phase 1 found no ESLint 10 peer conflict with `typescript-eslint@8.75.0`. Nothing was installed in this repo.

8. **`blackbox init --strict`.** Recommend adding it, with Seatbelt's meaning: Claude `"onFailure": "block"`, Cursor `"failClosed": true`, timeout 10 either way. The default stays fail-open.

9. **`afterShellExecution` and `afterMCPExecution` next to `postToolUse`.** Recommend install all three for v1. On the Phase 5 manual test, if one shell call writes two log lines that carry the same facts, drop `afterShellExecution` and keep `postToolUse`. Same check for MCP.
