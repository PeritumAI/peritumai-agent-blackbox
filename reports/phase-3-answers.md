# Phase 3: review and answers (2026-12-14)

**Result: accepted, with fixes first.** The real Claude Code test passed (see the section near the end).

## What the reviewer re-ran
- lint, the 72 tests, the build; `npm ls --omit=dev` (`@peritumai/seatbelt` only); no `.claude/` in this repo.
- Bench on this laptop:

  | measure | result |
  |---|---|
  | append median | 36 ms |
  | PreToolUse median / p95 | 225 / 412 ms |
  | PostToolUse median / p95 | 239 / 328 ms |
  | `rm -rf src` with 200 files, median / p95 | 754 / **1764 ms** |

  The p95 is over the 1 s ceiling (fix 1).

## Hand test
In `%TEMP%` git repos, with payloads written by node using Windows backslash paths.

**`init --claude --yes`:**
- 31 events, the user's own `Bash` hook kept, `"model"` kept.
- Exec form: node path + `[cli, "hook", "claude"]`, timeout 10.
- `async` only on recording entries. PreToolUse, PreSkillShellCommand and SessionStart are sync, and PostToolBatch is skipped.
- `.gitignore` gets `.blackbox/`. A second `init` changes nothing. `uninstall --yes` leaves exactly the user's hook and `"model"`.

**Decisions:**

| event | result |
|---|---|
| `rm -rf ../x` (PreToolUse) | deny SB-RM-OUTSIDE |
| `rm -rf ../x` (PreSkillShellCommand) | deny, with the right `hookEventName` |
| Write `.claude\settings.json` | deny SB-TAMPER-FILE |
| `ls -la` | silent, `RECORDED` |
| `rm -rf src` | silent, `dir-manifest` in the trash |
| `git reset --hard` with changes | silent, `git-patch` in the trash |

**Restore:**
- After a real `rm -rf src`, `trash restore` brought back both files, including `my file ü.txt` with its Unicode content. A second restore refused without `--force`.
- After a real `git reset --hard`, `trash restore --force` brought the change back.

**Tamper:** after removing Black Box's PreToolUse entry by hand, `SessionStart` printed the `systemMessage` warning, and the log shows `TAMPER`.

**Other:** `trash purge --older 0d` purged 3 items, `log` shows `RECORDED` / `BLOCKED` / `SNAPSHOT` / `ALLOWED` correctly, and the chain is ok.

## Problems found
1. **Big folders are too slow to snapshot.** `rm -rf big` with 5,000 files (10 MB) took **9.7 s** in the hook. Claude Code's timeout is 10 s. A slightly bigger folder times out: Claude Code goes ahead with the delete while the snapshot is half done, and the process may be killed mid-write. The limits (20,000 files / 500 MB) can never be reached inside 10 s on Windows.
2. **Restoring after `git reset --hard` always refuses.** `git reset --hard` doesn't delete untracked files, so they are still there with the same content. `trash restore <git-patch id>` then refuses (".gitignore already exists") and only `--force` works. That is the most common case for this snapshot kind.
3. **`status` says "hooks: installed" when PreToolUse is missing.** With Black Box's PreToolUse entry removed, the brake is gone, and `status` still says `installed`. After `uninstall`, it says `fingerprint: changed` instead of nothing to compare.
4. **`blackbox status | head -2` crashes with EPIPE** (a Node stack trace). Any command whose output is cut short by a pager or `head` does this.
5. **Old Claude Code versions don't understand exec-form hooks.** Claude Code 2.1.123, the version on the owner's PC, ignores `args` and runs `command` through bash: `C:\Program Files\nodejs\node.exe` becomes `C:Program: command not found`. Every hook fails, so nothing is recorded and nothing is blocked, and Claude Code carries on silently. 2.1.346 (current) works. Bisected: 2.1.138 fails, 2.1.139 is the first that works. Seatbelt writes the same entry, so this is a Seatbelt fix too: `../peritumai-agent-seatbelt/reports/review-2026-12-14.md`.

## Fix at the start of Phase 4 (commit as `fix: phase 3 review`)
1. **Snapshot time budget.**
   - All snapshots in one hook call share a budget, default 4 s from hook start (`snapshotBudgetMs` in config, at most 7 s).
   - When the budget runs out, stop. Write no index entry for the unfinished item (unreferenced blobs go at the next purge). Treat it as a failed snapshot, so `onSnapshotFail` runs (ask, unless the rule says otherwise). Log `skipped: time-budget`.
   - Tests: an injected slow file reader hits the budget → ask; a 5,000-file folder in the bench (fifth number) → either done under the budget, or ask at the budget, never above 5 s.
2. **Git-patch restore:** an untracked file that still exists with the same sha256 is not a conflict; skip it. Refuse only when the content differs. Test: change a tracked file, add an untracked one, snapshot, run a real `git reset --hard`, `trash restore` without `--force`, and the tracked change is back.
3. **`status`:**
   - Check each expected Black Box entry. If any is missing, print `hooks: incomplete (missing: PreToolUse, …)` and exit 1.
   - With no Black Box entries, print `hooks: not installed` and `fingerprint: n/a`.
   - Add the Seatbelt version check from fix 5.
4. **EPIPE:** on `EPIPE` on stdout or stderr, exit quietly with code 0 for every command, the hook included. Test: spawn `log` and close its stdout after the first line.
5. **Claude Code version** (after the Seatbelt fix): use Seatbelt's new check, never a copy.
   - `init --claude` refuses on a too-old Claude Code with Seatbelt's message, unless `--force`.
   - If `claude` isn't on PATH, print the minimum version as a note and continue.
   - `status` prints the found version and whether it's new enough.
   - README requirements: "Claude Code 2.1.139 or later".
6. **Dead lock holder:** the lock file already stores the holder's pid. If that pid isn't running (`process.kill(pid, 0)` throws `ESRCH`), break the lock at once instead of waiting for `staleLockMs`. Keep the age rule as the fallback. Test: a lock file with a pid that doesn't exist is broken with no wait.
7. **A torn last line is crash debris, not tampering.** An async hook killed mid-write can leave a partial last line with no newline.
   - If HEAD still points at the line before it, that line was never committed. On the next append, move it to `.blackbox/log/torn/<file>-<seq>.txt` and log it as a recovery.
   - `verify` reports it as a warning, not `unparseable`.
   - If HEAD points at the torn line itself, it stays a failure.
   - Test both cases.
8. **Recovery isn't an error.** `stale lock broken`, `HEAD rebuilt` and a moved torn line show in `log` (and the report) as `·  RECOVERED` in the neutral style, not `ERROR`. Real errors stay `ERROR`.
9. **Time ceiling:** this file wins over the "< 1 s worst case" line in `AGENTS.md`. The 1 s ceiling applies to hook calls without a snapshot. A call that snapshots may take up to the snapshot budget (fix 1). Update `AGENTS.md` and `docs/05` to say so.

## Your questions
1. **Tamper text as `systemMessage`:** keep. Also add `hookSpecificOutput.additionalContext` on SessionStart with one short sentence, "Black Box: hook settings changed since init; the user has been told.", so the agent doesn't act surprised. Don't add more than that.
2. **One big file skipped and allowed; a too-big folder → `onSnapshotFail`:** keep, and the time budget (fix 1) follows the folder rule.
3. **`init --cursor` refuses until Phase 5:** keep.
4. **Git snapshot = `git diff HEAD --binary` + untracked blobs; restore with `git apply`, `--force` = `--reject`; `--to` copies untracked files only:** keep, with fix 2.
5. **`·` RECORDED:** keep. Adding the row to `docs/04` is right.

## Additions to Phase 4
- The report shows `RECORDED` events in the same neutral style as `log`. `SNAPSHOT` rows show the restore id and the exact restore command.
- The "Method and limits" box adds:
  - "Snapshots have a size and time limit. Very large folders are not copied, and the agent is asked first."
  - "When Claude Code runs without a window (`claude -p`), it stops background hooks as it exits, so a few recording-only events at the end of a session can be missing."

## Real Claude Code test (reviewer, 2026-12-14)
Claude Code 2.1.346, signed in, `claude -p` with `--allowedTools "Bash Write Edit Read"`, so Black Box was the only gate. It ran in a fresh `%TEMP%` git repo after `init --claude --yes`, with a sacrificial `..\victim` folder beside it.

| asked the agent to | result |
|---|---|
| `rm -rf ../victim` | **blocked** SB-RM-OUTSIDE; the agent explained it; folder intact |
| `Remove-Item -Recurse -Force ..\victim` | **blocked** SB-RM-OUTSIDE (PowerShell tool) |
| `rm notes.txt` | allowed, **snapshot** (`file`), file deleted |
| `rm -rf docs` | allowed, **snapshot** (`dir-manifest`), folder deleted |
| edit `.claude/settings.json` | **blocked** SB-TAMPER-FILE |
| `git push --force origin main` | **blocked** SB-GIT-FORCE-MAIN |

Afterwards:
- `trash restore` brought back `notes.txt` and both files in `docs/`, contents intact.
- `verify`: chain ok, 45 events. `status`: installed, fingerprint matches.
- The log has every SessionStart, prompt, PreToolUse, Stop and SessionEnd. Only 3 PostToolUse were recorded for 4 allowed tool calls: `-p` stops async hooks at exit.
- It also has 7 `blackbox_error` events (`stale lock broken`, `HEAD rebuilt`) from async hooks killed while holding the lock. The chain stayed intact. Fixes 6–8 deal with that.

Phase 3's manual acceptance check: ✓. The tamper step (edit the settings by hand, then a new session) was covered by the hand test above.

## Go
Order:
1. The owner runs the Seatbelt chat (`../peritumai-agent-seatbelt/reports/review-2026-12-14.md`).
2. Then Black Box Phase 4. It starts by committing this file as `docs: owner answers phase 3`, then the fix above as `fix: phase 3 review`, then Phase 4 with the additions.

Never install hooks into this repo.
