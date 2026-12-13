# Phase 0: review and answers (2026-12-13)

**Result: accepted.** A careful preflight. The reviewer checked:
- the two commits: the untouched kit first, then `docs/03` + this report, both with the repo-local PeritumAI identity;
- that no `.claude/` exists in this repo and that `.cursor/` has only the kit's rules;
- that the Seatbelt part of `docs/03` is byte-identical to Seatbelt's verified copy;
- each "not exported" claim against Seatbelt's source. All are correct: `isSeatbeltHook`, `isBlackBoxHook`, `cursorHookCommand`, `findProjectRoot` and `currentBranch` exist but are not exported; `claude.respond` hard-codes `PreToolUse`; `maskDeep` already has the bearer, DB-password and env-assignment masks.

The reviewer also checked the current Claude Code hooks reference (https://code.claude.com/docs/en/hooks, 2026-12-13). Two facts from it change answers 1 and 2:
- Command hooks accept **`"async": true`**: the hook "runs in the background without blocking". An async hook can't block or decide (`permissionDecision` and `decision` have no effect). In `claude -p`, async hooks still running at teardown are killed.
- Hooks that match one event run **in parallel**.

These answers win over older docs.

## Your questions

1. **Speed wording:** accepted as you proposed. Hook body median under 80 ms on a 10,000-event log. Report the spawned-process median and p95 beside it, with no 80 ms promise for that one. Keep the 1 s ceiling. Don't retry the compile cache. **Addition:** on Claude Code, every recording-only hook is installed with `"async": true` (answer 2). Then the agent waits for a Black Box process only on `PreToolUse`, `PreSkillShellCommand`, `SessionStart` and `SessionEnd`. From Phase 2 on, the bench also reports "processes the agent waits for per tool call": Claude 1 (`PreToolUse`); Cursor depends on answer 9.

2. **Install tables:** accepted, with these changes.
   - **Claude: skip `PostToolBatch` too** (31 installs, 4 skips). It fires once per batch with every `tool_response` of the batch, which `PostToolUse` already records one by one. Logging both doubles the log size and the masking work and adds no fact.
   - **Claude: sync vs async.**
     - Sync (no `async`): `PreToolUse` and `PreSkillShellCommand`, because they decide. `SessionStart`, because the tamper check's warning must reach the user at once. `SessionEnd`, because an async hook can be killed at teardown and the session end would be lost.
     - Everything else gets `"async": true`.
   - **Order in the log:** async events can arrive a little after the event that followed them (e.g. a `post_tool` after the next `pre_tool`). `seq` is the order of arrival, and the hash chain covers that order. `ts` is the time the hook process started. `log` and the report show events in `seq` order; the report's "Method and limits" box gets one more sentence (Phase 4). Don't sort the chain by `ts`.
   - **Agents Window:** 18 installs accepted. Its docs don't mention async hooks; in Phase 5, check again and use async if it exists for recording-only events.
   - Every event keeps its original name: add `hookEvent` (the agent's own event name, from `raw.hook_event_name`) to `BlackBoxEvent` in Phase 2, because many names map onto one `kind`.

3. **`PreSkillShellCommand`:** install it (sync). The `respond` change is in the Seatbelt request below.

4. **Message after a snapshot:** silence on allow, as you recommend. The restore id goes in the log, `blackbox log` and the report. Drop the "Black Box saved {target} to the 7-day trash…" agent message from CURSOR-INSTRUCTIONS Phase 3 task 1 (docs commit, answer 6). The text stays only as the snapshot line in `blackbox log` and the report.

5. **Seatbelt exports:** accepted, plus two you didn't list: the `rules list` and `rules test` printers. Phase 1's `blackbox rules list / rules test` must print Seatbelt's format, and copying `rulesTable` / `formatRulesTest` would be a copy of Seatbelt code. The owner runs one Seatbelt chat **before Black Box Phase 1**. The request is `../peritumai-agent-seatbelt/reports/blackbox-exports.md`:
   - `isSeatbeltHook`, `isBlackBoxHook`;
   - `claudeHookEntry(nodePath, cliPath, { strict })` (the exec-form object);
   - `cursorHookCommand`;
   - `findProjectRoot`, `currentBranch`;
   - `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`;
   - `claude.respond(decision, event?)` taking the event name for `PreToolUse` and `PreSkillShellCommand`.

   Seatbelt stays version 1.0.0, because it has never been published. Phase 1 starts by checking that these exports exist in `../peritumai-agent-seatbelt/dist/index.d.ts`. If they don't, stop. Black Box adds `"async": true` to the Claude entry itself; that is Black Box's own install policy. Black Box writes its own settings merge (don't paste `claude-settings.ts` / `cursor-settings.ts`).

6. **Stale docs:** yes. Phase 1's first commit after this file is `docs: sync with Seatbelt 1.0 API`. It covers every row of your "Where the other docs disagree" table plus answers 1–5 and 9. Files: `docs/01`, `docs/02`, `docs/05`, `docs/06`, `AGENTS.md`, `.cursor/rules/00-project.mdc`, `.cursor/rules/30-testing.mdc`, `CURSOR-INSTRUCTIONS.md` (§5, §8, Phase 3 task 1), `README.md` (speed line), `prompts/01`–`05`, and the `docs/03` install tables. Keep the docs short; change only what is wrong.

7. **Dev-dependency pins:** accepted: `typescript@6.0.3`, `tsup@9.0.0`, `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `@types/node@24.19.5`, `eslint@10.16.0`, `typescript-eslint@8.75.0`. If `npm install` reports a peer conflict, use `eslint@9.39.5` + `@eslint/js@9.39.5` and say so.

8. **`init --strict`:** yes, with Seatbelt's meaning. Claude gets `"onFailure": "block"` on the **sync** entries only, because an async hook can't block anyway. Cursor gets `"failClosed": true`. `timeout` 10 everywhere. The default stays fail-open.

9. **`afterShellExecution` / `afterMCPExecution` beside `postToolUse`:** install all three for now. Phase 5's manual test decides; drop the duplicate if both carry the same facts.

## For Phase 2 (noted now so it isn't lost)
- Store only the normalised fields, never `raw` (it holds file bodies on `beforeReadFile` and `user_email` on every Agents Window event). The one exception is reading `edits` from `raw` for `reverse-edit` (Phase 5). Mask those before writing.
- The 20-process append test now matters in real use: async hooks append in parallel.

## Go
Order:
1. The owner runs the Seatbelt chat (`../peritumai-agent-seatbelt/reports/blackbox-exports.md`).
2. Then Black Box Phase 1, which starts: commit this file as `docs: owner answers phase 0`, then the docs sync commit (answer 6), then Phase 1.

Never install hooks into this repo.
