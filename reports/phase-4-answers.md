# Phase 4: review and answers (2026-12-14)

**Result: accepted, with fixes first.** All nine Phase 3 fixes work, and the HTML report escapes everything it shows. Two things in the report and one in Seatbelt still say something untrue. Fix them before Phase 5.

## What the reviewer re-ran
lint passed, all 88 tests passed, and the build passed. `npm ls --omit=dev` shows `@peritumai/seatbelt` only.

## Hand test of the Phase 3 fixes
All of these ran in a `%TEMP%` git repo with Windows backslash payloads.

| fix | result |
|---|---|
| `status` with PreToolUse removed | `hooks: incomplete (missing: PreToolUse)`, exit 1 ✓ |
| `status` version line | `claude code: 2.1.346 (ok)` ✓ |
| `log \| head -1`, `status \| head -1` | exit 0, no EPIPE trace ✓ |
| lock file holding a dead pid | broken at once (hook took 416 ms), shown as `RECOVERED stale lock broken` ✓ |
| torn last line after HEAD | `verify` warns and exits 0. The next hook moves it to `log/torn/…-43.txt` (`RECOVERED`), and the chain stays OK ✓ |
| torn line that HEAD points at | `verify` fails, exit 1 ✓ |
| `git reset --hard` + identical untracked file | `trash restore` works **without** `--force` ✓ |
| `rm -rf` of 20,000 files | the time limit stops the copy and the agent is asked, at 4.3 s in total ✓, **but see fix 1** |

**Real Claude Code 2.1.346 (`claude -p`, playground repo):**
- The agent created `notes.txt`, then ran `rm notes.txt` and `rm -rf docs`.
- Both were snapshotted (`file` and `dir-manifest`).
- The log has 10 events and the chain is OK.
- Stop and SessionEnd were recorded. **No ERROR and no RECOVERED lines this time.**

**HTML report:**
- A command containing `"><img onerror>`, `<script>`, `javascript:` and an AWS key renders as text, with the key shown as `⟦SECRET:AWS_KEY⟧`.
- The only `<script>` is the filter script. The only URL is the SVG namespace.
- The report is 20 KB, and Method and limits has both new sentences.

## Fix at the start of Phase 5 (commit as `fix: phase 4 review`)
1. **A snapshot that was not taken must not look like one.**
   - Today a `skipped: time-budget` row shows as `◆ Snapshot` in the log and the report. It counts in the "snapshots" tile and lists the folder under Files changed as "deleted 1".
   - Instead, show it with the label `NOT SAVED` (a warn mark, in Attention, filter name `not-saved`), and leave it out of the snapshots tile.
   - Reason text: "Black Box could not save {path} to the trash: {too large | over the time limit}. Nothing was copied."
   - Do the same for a `too-large` item whose snapshot failed.
2. **Files changed lists only what really changed or was saved.**
   - Today it builds rows from pre-tool events. A **blocked** Write to `.claude\settings.json` showed as "written 1", and `git reset --hard` was counted twice (its snapshot row and its Bash row).
   - New rule: rows come only from
     - (a) snapshot events with a trash id, labelled "copy in trash" with the restore command;
     - (b) `post_tool` events of Write, Edit and MultiEdit with a `file_path` ("written" or "edited").
   - Never count from `pre_tool` events, and never from a denied event. One row per path. The "files changed" tile counts the same rows.
   - Tests: a blocked write and an asked delete with no PostToolUse are not listed, and a snapshot plus its Bash row make one row.
3. **Seatbelt's failed-snapshot message.**
   - In the 20,000-file test the agent was told "Black Box saved …\src\big to the 7-day trash before deleting" when nothing was saved.
   - The text comes from Seatbelt, so it is fixed there (`../peritumai-agent-seatbelt/reports/review-2026-12-14b.md`, commit `fix: snapshot failure message`).
   - Here, add one test: a time-budget `ask` reason contains "could not save" and not "Black Box saved".
4. **Timestamps follow the order.**
   - Snapshot rows are written before their tool row but get a later `ts`, so the report shows 13:25:03 above 13:24:59.
   - Give snapshot drafts the tool draft's `ts`.
5. **SessionEnd detail.** The log shows the bare word `other`. Show `SessionEnd (other)`, and do the same for any event whose detail is only a reason.

## Answers to the Phase 4 questions
1. **400 timeline rows:** yes.
2. **docs/07:** yes, add the two sentences. The content guide should hold every sentence the product prints, word for word.
3. **Windows `tasklist` check:** yes. It runs only on the rare dead-pid path.
4. **Seatbelt exporting the version sentences:** no. They name different products. Keep them here.
5. **Printed PDF:** not blocking. The owner prints one report during the final hand-try.

## Additions to Phase 5
- **Version:** set `1.0.0` in `package.json` and `CHANGELOG.md`, matching Seatbelt. It stays unpublished, and the owner can change it before publishing. The report footer then reads v1.0.0.
- **Seatbelt dependency:**
  - Keep `file:../peritumai-agent-seatbelt` for now.
  - `docs/PUBLISH.md` gets the ordered steps:
    1. rewrite Seatbelt's commit email to `danilo@peritumai.com`;
    2. publish Seatbelt 1.0.0;
    3. pin `"@peritumai/seatbelt": "1.0.0"` here;
    4. `npm install`, test, then push and tag.
  - CI installs the published Seatbelt. Until then it is expected to fail; say so at the top of `ci.yml`.
- **Cursor manual test:**
  - Cursor writes the fixture tests.
  - The live test in Cursor is the **owner's**, in a `%TEMP%` repo, using the steps in the report. List them under "Owner hand-try".
  - Never write `.cursor/hooks.json` in this repo. `.cursor/rules` stays as it is.
- **README:**
  - Requirements: Node 22+, Claude Code 2.1.139 or later, and the Cursor version that has hooks (from Cursor's docs).
  - Limits: the snapshot size and time limit, and the `claude -p` sentence.
  - No "safe", "tamper-proof" or "guarantee".
- **Report section in §11:** list `npm pack --dry-run` contents and the CI matrix.
