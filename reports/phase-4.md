Phase 4 — HTML incident report: done

Acceptance:
- ✓ `blackbox report` writes one self-contained HTML file (inline shield SVG and CSS, no external resources). Sections match the preview: header, summary tiles, attention, timeline, files changed, method and limits, footer. Light is the default, dark follows `prefers-color-scheme`, print forces light, chips set `print-color-adjust: exact`, and `@page` is A4.
- ✗ A printed A4 PDF was not produced here. The browser tool cannot open `file://`, so the layout was checked from the generated HTML, not from a print preview.
- ✓ A command containing `<script>alert(1)</script>`, `"><img onerror`, and `javascript:` is stored and shown as text. The test covers project, session, tool, command, path, reason, rule, snapshot id, verify warning, and version.
- ✓ Masked secrets render as `⟦SECRET:…⟧`. The sample AWS key is not in the HTML.
- ✓ A valid chain says verified to that seq. A tampered log says broken at that seq and names `edited`.
- ✓ `RECORDED` and `RECOVERED` use the neutral mark. A snapshot row shows the trash id and `blackbox trash restore <id>`.
- ✓ Method and limits is the content-guide paragraph plus the two phase 3 sentences. The footer is the content-guide sentence.
- ✓ `--open` calls `execFile` with the path as its own argument (`start ""` via `cmd.exe` on Windows, `open`, or `xdg-open`).
- ✓ A 5,000-event report is under 2 MB. The timeline shows the first 400 rows and a note for the rest.
- ✓ lint, test (88), and build passed. `npm ls --omit=dev` is `@peritumai/seatbelt` only.

Commands: lint ✓ · test ✓ (88) · build ✓ · npm ls --omit=dev: `@peritumai/seatbelt` only

Perf (10,000-event log, then 21 samples, then one 5,000-file snapshot):
- in-process append median 21.3 ms
- spawned `hook claude` PreToolUse median 156.9 ms, p95 193.1 ms
- PostToolUse median 152.5 ms, p95 172.8 ms
- spawned PreToolUse `rm -rf src` with 200 files: median 472.1 ms, p95 542.6 ms
- spawned PreToolUse `rm -rf big` with 5,000 files: 3666.9 ms, done (snapshot finished, empty stdout, under 5 s)
- Processes the agent waits for per tool call: Claude 1 (`PreToolUse`)

The review fixes are in `ab93082` (`fix: phase 3 review`). This report is the phase 4 work on top of that.

Changed files:
- `src/report/escape.ts`, `copy.ts`, `logo.ts`, `styles.ts`, `html.ts`
- `src/commands/report.ts`, `src/main.ts`
- `tests/unit/report.test.ts`, `tests/unit/cli.test.ts`

Seatbelt API used / missing: `claudeCodeVersion`, `CLAUDE_CODE_MIN_VERSION`, plus the existing `decide`, `agents.claude`, `maskDeep`, and `isBlackBoxHook`. The version check is Seatbelt's. Seatbelt does not export the three user-facing sentences (`olderClaudeMessage`, `missingClaudeNote`, `claudeStatusText`), so those sentences are repeated here and filled with `CLAUDE_CODE_MIN_VERSION`.

Deviations:
- The 1 s ceiling for a hook that does not snapshot, and the snapshot budget for one that does, is now also in `docs/02-ARCHITECTURE.md`, `CURSOR-INSTRUCTIONS.md`, and `README.md`. The answers named `AGENTS.md` and `docs/05`; the same sentence was copied in the other three.
- On Windows, `process.kill(pid, 0)` returned `ESRCH` for hook processes that were still running, and breaking the lock on that signal lost events in the 20-way append test. A dead pid is accepted only when `tasklist` also does not show it, and the lock file still contains that pid. POSIX still uses `ESRCH` alone.
- `blackbox report` with no `--all` keeps the latest session and also session-less events whose seq falls inside that session, so `stale lock broken`, `HEAD rebuilt`, and a moved torn line still appear.
- Timelines longer than 400 events keep the first 400 and say how many later events are only in `blackbox log`.

Questions for the owner:
1. Is 400 timeline rows the right page? Recommend yes. Attention, files, and the chain still cover the whole selection, and a 5,000-event file stays under 2 MB.
2. Should `docs/07` grow by the two new method sentences? Recommend no. The guide keeps the exact paragraph; the report appends the two sentences after it.
3. Is the Windows `tasklist` confirmation acceptable? Recommend yes. It stops a false `ESRCH` from dropping the lock, and a lock whose pid is really gone is still broken without waiting out `staleLockMs`.
4. Should Seatbelt export the three version sentences so Black Box does not repeat them? Recommend yes, later. The check itself already comes from `claudeCodeVersion`. The wording can stay duplicated until that export exists.
5. Should the unprinted PDF block Phase 5? Recommend no. Print CSS is in the file. Please print one report from the throwaway repo when you next open it.

Next: Phase 5 — waiting for "go".
