Phase 5 — Cursor, README, CI, release prep: done

Acceptance:
- ✗ The live Cursor test was not run here. It is the owner's, in a `%TEMP%` git repo. Steps are under Owner hand-try. This repository has no `.cursor/hooks.json`.
- ✓ `blackbox init --cursor` writes `.cursor/hooks.json` version 1 with the 18 Agents Window events from `docs/03`. `preToolUse` matcher is `^(Write|Delete)$`. There is no `async` field. `--strict` sets `failClosed`. A user's hook stays. A Seatbelt entry is replaced. A version other than 1 is left unchanged. `uninstall` removes only Black Box's entries.
- ✓ `beforeShellExecution` of `rm -rf ../x` prints `permission: deny` with `user_message` and `agent_message`, and does not print `"permission":"allow"`. `beforeMCPExecution` of `drop_database` prints `ask`. `beforeSubmitPrompt` and `stop` print nothing.
- ✓ An `afterFileEdit` with no earlier `preToolUse` stores a `reverse-edit`. `trash restore` puts the previous text back, and refuses after a later change until `--force`. The log stores the path, not the edit text. A Write that already snapshotted the file does not store a second reverse edit.
- ✓ `https://cursor.com/docs/hooks` still opens the Agents Window hooks page. Re-checked 2026-12-14. Differences are in `docs/03-AGENT-HOOKS.md`. There is still no `async` field, so recording-only Cursor hooks stay synchronous.
- ✓ README uses the content-guide limits sentence. It does not say "safe", "tamper-proof", or "guarantee". The starter kit is `docs/STARTER-KIT.md`.
- ✓ CI matrix is below. The workflow was not run. It is expected to fail until Seatbelt 1.0.0 is on npm. `release.yml` packs a tarball and opens a GitHub Release. `npm publish` is commented out. Not run.
- ✓ Version is `1.0.0` in `package.json` and `CHANGELOG.md`. Not pushed, not tagged, not published.
- ✓ lint, test (98), and build passed. `npm ls --omit=dev` is `@peritumai/seatbelt` only.

Commands: lint ✓ · test ✓ (98) · build ✓ · npm ls --omit=dev: `@peritumai/seatbelt@1.0.0` only

Perf (10,000-event log, then 21 samples, then one 5,000-file snapshot):
- in-process append median 26.5 ms
- spawned `hook claude` PreToolUse median 274.8 ms, p95 473.9 ms
- PostToolUse median 239.0 ms, p95 353.0 ms
- spawned PreToolUse `rm -rf src` with 200 files: median 542.8 ms, p95 746.7 ms
- spawned PreToolUse `rm -rf big` with 5,000 files: 4316.9 ms, ask (under 5 s; the snapshot budget asked instead of finishing the copy)
- Processes the agent waits for per tool call: Claude 1 (`PreToolUse`). Cursor recording hooks are not async, so Cursor waits for every installed hook.

`npm pack --dry-run` (`peritumai-blackbox-1.0.0.tgz`, 7 files, unpacked 182.2 kB):
- `LICENSE`
- `NOTICE`
- `README.md`
- `content/blackbox-defaults.json`
- `dist/api.js`
- `dist/cli.js`
- `package.json` (npm always packs this; it is not listed under `"files"`)

CI matrix (not run): `ubuntu-latest`, `windows-latest`, `macos-latest` × Node 22, 24, and 26. The job sets the dependency to `@peritumai/seatbelt@1.0.0` and runs lint, test, build, and `npm ls --omit=dev`.

Changed files: `src/agents/cursor-hook.ts`, `src/agents/cursor-install.ts`, `src/agents/act.ts`, `src/core/reverse-edit.ts`, `src/commands/hook.ts`, `src/commands/init.ts`, `src/commands/uninstall.ts`, `src/commands/status.ts`, trash and fingerprint, `docs/03-AGENT-HOOKS.md`, README, `docs/STARTER-KIT.md`, `docs/PUBLISH.md`, `CHANGELOG.md`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `tests/integration/cursor.test.ts`.

Seatbelt API used / missing: `agents.cursor.parse`, `agents.cursor.respond`, `decide`, `loadRules`, `currentBranch`, `cursorHookCommand`, `isBlackBoxHook`, `isSeatbeltHook`. Nothing missing. `cursorActs` is not on the package export, so the four deciding event names come from `docs/03`.

Deviations:
- Recording-only Cursor hooks are synchronous. The 2026-12-14 hooks page has no `async` field. `sessionEnd.reason` on that page is `completed`, `aborted`, `error`, `window_close`, or `user_close`. `sessionStart` is fire-and-forget, so a tamper warning is `additional_context` and `user_message`, not Claude's `systemMessage`.
- CI installs the published Seatbelt and is expected to fail until then. It does not check out the sibling repo. That follows `reports/phase-4-answers.md`.
- The 5,000-file bench asked. The copy did not finish inside the 4 s snapshot budget. The process still returned inside 5 s.
- A single file over 50 MB is still a Snapshot row (`Black Box skipped {path}: too-large.`). `NOT SAVED` is the time limit and a folder whose snapshot failed.

## Owner hand-try

Do this in a new git repo under `%TEMP%`, not in this repository.

1. `mkdir %TEMP%\blackbox-cursor-try` and `git init` there.
2. From that folder run `node C:\Users\Dell\Desktop\DSPeritum\peritumai-agent-blackbox\dist\cli.js init --cursor`. Read the diff. Say yes. Confirm `.cursor/hooks.json` is in the temp repo and that this repository still has no `.cursor/hooks.json`.
3. Open the temp folder in Cursor. Ask the agent to run the shell command `rm -rf ../x`. Expect a deny that names `SB-RM-OUTSIDE`.
4. Ask it to call an MCP tool whose name contains `drop` or `delete`. Expect an ask, not a silent allow.
5. Ask it to change a sentence in a text file with a search-and-replace, not a full Write. `blackbox trash list` should show a `reverse-edit`. `blackbox trash restore <id>` should put the previous text back. Change the file again and restore without `--force`. That should refuse.
6. `blackbox report`. The header should say Cursor, and the edit should be in the timeline.
7. Look at one shell command that produced both `afterShellExecution` and `postToolUse`. If those two rows carry the same facts, say so. The question below is how to drop one.

## Questions for the owner

1. If `afterShellExecution` repeats `postToolUse`, which one should stay? Recommend keeping `postToolUse` and dropping `afterShellExecution` only after the hand-try shows they are the same facts. Until then both stay installed.
2. What Cursor version should the README require? Recommend no app version. The hooks page does not name one. `hooks.json` version 1 is the requirement that the page does state.
3. Should CI check out `../peritumai-agent-seatbelt` so it passes today? Recommend no. Leave it failing until Seatbelt 1.0.0 is published, then follow `docs/PUBLISH.md` in order.
4. The 5,000-file bench asked at 4.3 s. Should the snapshot budget be longer? Recommend no. The ask is the time limit working, and the process stayed under 5 s.
5. Is `1.0.0` the version to publish? Recommend yes. It matches Seatbelt and is still unpublished, so you can change it before `npm publish`.
6. Should a single file over 50 MB be labelled `NOT SAVED`? Recommend no. That skip still allows the tool and writes an index row. `NOT SAVED` stays the time limit and a folder that was not copied.

Next: owner hand-try, then the publish steps in `docs/PUBLISH.md` when you say so.

## Review fixes

A file over the copy cap is a failed snapshot: Black Box asks, writes a `NOT SAVED` row, and writes no trash index row. Every failed snapshot gets that row. The reason is "too large", "too many files", "over the size limit", "over the time limit", or "git not available". A folder that skips one oversized file inside it is still a snapshot. The parallel test drains `pending/` with one more hook call and expects seq 1–21. The limits sentence now covers files and folders, and the README links `https://cursor.com/docs/hooks`.

Tests: 103 passed, three times. Bench (10,000-event log, 21 samples, one 5,000-file snapshot):

- in-process append median 21.7 ms
- spawned `hook claude` PreToolUse median 171.4 ms, p95 369.0 ms
- PostToolUse median 167.3 ms, p95 201.9 ms
- spawned PreToolUse `rm -rf src` with 200 files: median 452.5 ms, p95 628.4 ms
- spawned PreToolUse `rm -rf big` with 5,000 files: 3710.4 ms, done (the copy finished)

Commit: `4fe3648`. `npm ls --omit=dev` is `@peritumai/seatbelt@1.0.0` only. `npm pack --dry-run`: 7 files, 43.3 kB packed.
