# Phase 5: review and answers (2026-12-14)

**Result: accepted after one more short fix round.** Cursor works end to end, and so do the README, CI and release prep. Two snapshot cases still tell the user something was saved when it was not, and one test is flaky. Fix those, and Black Box is ready for the owner's hand-try.

## What the reviewer re-ran
- lint ✓ · build ✓ · `npm ls --omit=dev` = `@peritumai/seatbelt` only ✓.
- Tests: 97 of 98 passed. `tests/integration/parallel.test.ts` failed in the full run and in 1 of 5 runs on its own (seq 1–16 of 20). See fix 3.
- Outside the tests, three rounds of 20 parallel real hook calls logged all 60 events, with nothing left in `pending/` and the chain OK. **No events are lost in normal use.** The test is too strict under load.
- `npm pack --dry-run`: 7 files, 43.2 kB packed (dist, content, README, LICENSE, NOTICE, package.json) ✓.
- This repo has no `.claude/settings.json` hooks and no `.cursor/hooks.json` ✓.

## Hand test of the Phase 4 fixes (Claude payloads in `%TEMP%`)
| check | result |
|---|---|
| `rm -rf src/big` (20,000 files) | ask: "Black Box could not save … Nothing was copied. The user needs to confirm." Labelled `NOT SAVED` in the log, the report and Attention, and not counted as a snapshot ✓ |
| blocked Write to `.claude\settings.json` | not in Files changed ✓ |
| Write + PostToolUse | Files changed: `n.txt — written 1` ✓ |
| snapshot row time | same `ts` as its tool row ✓ |
| SessionEnd | `SessionEnd (other)` ✓ |
| **`rm src/huge.bin` (60 MB)** | **✗ allowed. The log says "Black Box saved …huge.bin to the 7-day trash before deleting". The row is `SNAPSHOT`, the "snapshots" tile counts it, and `trash list` shows a 62,914,560-byte item that holds nothing.** See fix 1. |
| **`git reset --hard` with 20,000 untracked files** | ask with the right "could not save" text ✓, **but no `NOT SAVED` row**, because only `time-budget` gets one. See fix 2. |

## Hand test of Cursor (payloads in a `%TEMP%` repo)
- `init --cursor`: `hooks.json` version 1, 18 events, and `preToolUse` matcher `^(Write|Delete)$`.
- `beforeShellExecution` `rm -rf ../x` → deny with `user_message`/`agent_message`. `beforeMCPExecution` `drop_database` → ask.
- `preToolUse` Delete → `file` snapshot. `afterFileEdit` → `reverse-edit`, and `trash restore` put "hello world" back. After a later change, it refused without `--force` (exit 1).
- The prompt's AWS key was masked. The `beforeReadFile` body was not stored. Stop was recorded. The report header says Cursor.
- On Windows the hook command is PowerShell form (`& "node.exe" "cli.js" hook cursor`). Only a live Cursor run can confirm Cursor runs it that way. That is item 1 of the owner hand-try.

## Fix first (commit as `fix: phase 5 review`)
1. **A file too large to copy is a failed snapshot.**
   - This reverses the Phase 3 Q2 answer. That answer missed that the tool row then says "saved" and the trash shows a restorable-looking item.
   - Treat `too-large` like any failed snapshot:
     - call `decide` again with `snapshotFailed: true`, so the user gets Seatbelt's "could not save … Nothing was copied" ask;
     - write a `NOT SAVED` row;
     - write **no** trash index row.
   - Test: `rm` of a file over `snapshotMaxFileBytes` → ask; the reason contains "could not save" and never "Black Box saved"; `trash list` is empty; the report's snapshots tile is 0.
   - A folder snapshot that skips a single too-large file inside it is still a snapshot. List the skipped files in that item, as today.
2. **Every failed snapshot gets a `NOT SAVED` row**, not only `time-budget`.
   - The reason is in plain words: "too large", "too many files", "over the size limit", "over the time limit" or "git not available".
   - Add `skipped` values to match, and test a git-patch over the file cap.
3. **Parallel test:**
   - After the 20 calls, run one more hook call so `pending/` is drained.
   - Then assert seq is 1–21 with no gaps, all 20 `echo n` commands are present, and `pending/` is empty.
   - Raise spawn-heavy test timeouts to 30 s, because GitHub's Windows runners are slower than this laptop.
   - Run `npm test` three times in a row; all three must pass.
4. **README and docs/07:**
   - The limits sentence becomes: "Snapshots have a size and time limit. Files and folders that are too large are not copied, and the agent is asked first."
   - Link `https://cursor.com/docs/hooks` (the stable public URL), not the address it redirects to.
5. Update CHANGELOG 1.0.0 to match (one line).

## Answers to the Phase 5 questions
1. **`afterShellExecution` vs `postToolUse`:** keep both for now. The owner checks this in the hand-try, and we drop one afterwards if it repeats the same facts.
2. **Cursor version in README:** yes, no app version; `hooks.json` version 1 is the requirement.
3. **CI checkout of the sibling repo:** no. It stays expected-to-fail until Seatbelt is published.
4. **Snapshot budget:** keep 4 s.
5. **Version 1.0.0:** yes. The owner can still change it before publishing.
6. **Single file over 50 MB:** **yes, `NOT SAVED`, and ask.** See fix 1.

## Owner hand-try (after the fix round; the reviewer checks the result)
A. **Cursor, live:** the 7 steps in `reports/phase-5.md` ("Owner hand-try"), in `%TEMP%\blackbox-cursor-try`. Note in particular:
   - **step 3** (does the deny appear? That proves Cursor runs the PowerShell-form command on Windows);
   - **step 7** (whether `afterShellExecution` and `postToolUse` repeat each other).

B. **Claude Code, interactive** (not `-p`):
   - In a `%TEMP%` repo with `blackbox init --claude`, ask Claude to delete a folder inside the project, then ask it to delete `..\something`.
   - Expect a quiet snapshot for the first and a block for the second.
   - Then run `blackbox trash restore <id>` and `blackbox report --open`.

C. **Print:** in the opened report press Ctrl+P → Save as PDF (A4). Check that the chips keep their colours, nothing is cut off, and the timeline breaks across pages cleanly.
