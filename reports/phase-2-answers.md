# Phase 2: review and answers (2026-12-13)

**Result: accepted, with three fixes first.**

## What the reviewer re-ran
- The fix commit `8f07383`:
  - the CLI works through a Windows junction (`--version` printed);
  - `rules test --tool PowerShell` blocks `Remove-Item … C:\Users\Dell\Documents` (SB-RM-OUTSIDE);
  - the README pitch and the `docs/07` sentence are fixed.
- lint, the 54 tests and the build; `npm ls --omit=dev` (`@peritumai/seatbelt` only); no hook files in this repo.
- Bench, twice. The laptop is noisy, so the numbers move between runs:

  | measure | run 1 | run 2 |
  |---|---|---|
  | append median | 25.9 ms | 23.0 ms |
  | PreToolUse median / p95 | 181 / 296 ms | 225 / 330 ms |
  | PostToolUse median / p95 | 545 / 2040 ms | 201 / 228 ms |

  Run 1 ran right after the test suite. Only PreToolUse is waited for on Claude, and it stays well under the 1 s ceiling.

## Hand test
In a temp git repo under `%TEMP%`, the reviewer wrote real-shaped payloads as JSON files with node, using Windows backslash paths:
- 8 Claude events: SessionStart, UserPromptSubmit with an AWS key and secret, PreToolUse PowerShell `Remove-Item`, PostToolUse Write with a GitHub token, PostToolUse Bash with `DB_PASSWORD=` and `Bearer`, PostToolUse Read with a 200,000-character response, SessionEnd, and a Notification with `cwd` in another folder;
- 3 Agents Window events: `beforeReadFile` of `.env` with a body, `beforeShellExecution`, `afterFileEdit` with edit bodies; each with `user_email`;
- garbage stdin.

**What worked:**
- Every call exited 0 with no output.
- A grep for every secret, the e-mail, the read body, the edit body and the transcript path found nothing.
- `beforeReadFile` stored the path and size only, and `hookEvent` is on every event.
- 20 parallel hook processes gave seq 1–20, 20 distinct events and a clean chain.
- `verify` caught every edit:

  | edit | result |
  |---|---|
  | middle line edited | `edited` |
  | middle line deleted | `missing` |
  | two lines swapped | `reordered` |
  | last line edited | `edited` |
  | last 3 lines deleted | `missing` |
  | the day's file deleted | `missing` |
  | HEAD deleted | warning, exit 0 |

- `log` and `anchor` work.

## Three problems
1. **Big tool output makes the hook very slow.** A 100,000-character `tool_response` took 15 s, and 200,000 took about 64 s. The cause is one quadratic secret pattern in Seatbelt (`secret.password_assignment`). Black Box makes it worse because it masks the full text and only then truncates. On Claude, PostToolUse is async, so the agent doesn't wait, but the process keeps a CPU core busy for a minute. On the Agents Window the agent does wait.
2. **Mac and Linux paths are masked away** (your question 5). `/Users/…/src/app.ts` is stored as `⟦SECRET:SECRET⟧.ts`. On macOS and Linux every path looks like that, so the log would lose its file names. This is Seatbelt's entropy rule. It must be fixed in Seatbelt, not left as it is.
3. **Events go to the wrong folder.** The hook stores each event under `projectRoot(event.cwd)`. When the agent's `cwd` is another folder (Claude can `cd` elsewhere), Black Box creates a new `.blackbox/` there and splits the log. The test Notification created `other\.blackbox\` with its own chain starting at seq 1.

Problems 1 and 2 are written up for Seatbelt in `../peritumai-agent-seatbelt/reports/review-2026-12-13b.md`. The owner runs that Seatbelt chat before Phase 3.

## Fix at the start of Phase 3 (commit as `fix: phase 2 review`)
1. **One log per project.** Pick the store folder in this order, and never from `event.cwd`:
   1. Claude: the `CLAUDE_PROJECT_DIR` environment variable, which Claude Code sets for hooks.
   2. Agents Window: the first entry of the payload's `workspace_roots`. Reading `raw` only to route the event is fine; it is still never stored.
   3. Otherwise: the hook process's working directory.

   Pass the result through `projectRoot`. The event keeps its own `cwd` field.

   **Test:** a payload whose `cwd` is another existing temp folder lands in the project's log, and the other folder gets no `.blackbox/`.
2. **Cut before masking.**
   - Before `maskDeep`, cut every string to its limit plus 4,096 characters (longer than any secret).
   - Mask, then truncate to the final limit as today.
   - A secret that straddles the first cut must never appear in the stored text, not even in part.

   **Tests:**
   - a 1,000,000-character `tool_response`, both `'x'` repeated and random base64, is recorded with the in-process hook body under 200 ms;
   - an AWS key placed across the first cut is not in the log.
3. **HEAD behind the log (your question 4):** do what you recommend, now. On append, read the last line of HEAD's file. If that seq is ahead of HEAD, continue from that line and log it the same way as a missing HEAD (`blackbox_error` "HEAD rebuilt", `docs/05` step 2). Test it with a crash simulation: write the line, skip the HEAD rename, append again, then `verify` is clean and no seq repeats.
4. **Paths stay readable.** After the Seatbelt fix, the fixtures' forward-slash variants must store `file_path` and `cwd` exactly as given (`/Users/…`, `/home/…`, `C:/…`). Add that assertion. The Seatbelt dependency is a `file:` link, so rebuild Seatbelt's `dist/` first if it is stale.
5. **`verify` text for a cut-off tail:** print `missing seq 13–15 (after line 12)` instead of `missing seq 15 … line 0`.

## Your questions
1. **Pending file names:** keep epoch ms + pid + random.
2. **fsync** once per append call, before HEAD: keep.
3. **Empty stdin** writes nothing; unparseable JSON writes `blackbox_error`: keep.
4. **HEAD behind the last line:** yes, fix item 3 above, in this fix commit.
5. **Entropy masks forward-slash paths:** no, don't leave it. Seatbelt fixes it (problem 2), and Black Box adds the test in fix item 4. Don't special-case paths in Black Box.
6. **`beforeReadFile` size:** use UTF-8 bytes (`Buffer.byteLength(content, 'utf8')`), because that is the file size people know. The field name stays `size`; the docs say "bytes".
7. **Daily file follows the append clock (UTC):** keep.

## Additions to Phase 3
1. **`log` labels:** an event without a decision (everything recording-only) shows a neutral label, such as `·` with `RECORDED` (match `design/` if it has one). `ALLOWED` only appears for a real `allow` decision on PreToolUse/PreSkillShellCommand. Today every line says ALLOWED, including the prompt and SessionEnd, which reads as if Black Box approved them.
2. **`init` refuses to install into the Black Box or Seatbelt repo.** If the target project's `package.json` name is `@peritumai/blackbox` or `@peritumai/seatbelt`, print why and exit 1. No override flag. Test it.
3. **Use Seatbelt's builders.** Use `claudeHookEntry(node, cli, { strict })` for every Claude entry, then add `"async": true` to recording-only entries yourself. Use `isBlackBoxHook` / `isSeatbeltHook` for detection and `cursorHookCommand` when Phase 5 needs it. Never write your own copy.
4. **The real-Claude manual test** (prompt 03 acceptance) is done by the reviewer, not by you. You can't sign in to Claude. Write the steps in `docs/QA-SCRIPT.md` (§9) and cover the same cases with spawned hook processes and fixtures. In the report, mark that check "reviewer".
5. **The bench adds a fourth number:** spawned PreToolUse for `rm -rf src` with a snapshot of a 200-file `src/`, median and p95.

## Go
Order:
1. The owner runs the Seatbelt masking chat (`../peritumai-agent-seatbelt/reports/review-2026-12-13b.md`).
2. Then Black Box Phase 3. It starts by committing this file as `docs: owner answers phase 2`, then the fix above as `fix: phase 2 review`, then Phase 3 with the additions.

Never install hooks into this repo.
