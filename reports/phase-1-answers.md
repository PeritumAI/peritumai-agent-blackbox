# Phase 1: review and answers (2026-12-13)

**Result: accepted, with two shared bugs to fix first.** The reviewer re-ran:
- lint (eslint 10.16.0 + `tsc --noEmit`), the tests (39), the build;
- `npm ls --omit=dev` (`@peritumai/seatbelt@1.0.0` only).

The reviewer also checked that the commits use the PeritumAI identity and that no hook files exist in this repo, and then tried the CLI in a temp repo:
- `--help`, `rules list`;
- the non-TTY output (no ANSI codes) and `FORCE_COLOR=1`;
- `hook claude` with garbage stdin (exit 0, no output);
- `rules test` for `rm -rf node_modules` (no rule), `rm -rf src` (snapshot SB-RM-INSIDE) and `git reset --hard` (snapshot SB-GIT-REWRITE).

The docs sync is correct, and the extra edits to `docs/04` and `docs/07` were the right call. Using Seatbelt's exports, with no git process started, is exactly what was asked.

The Seatbelt export change (`6b8301b`) was reviewed too: helpers made public with no behaviour change, 226 tests, lint clean.

## Two bugs (in Seatbelt and copied here)
Both are written up for Seatbelt in `../peritumai-agent-seatbelt/reports/review-2026-12-13.md`. The owner runs that Seatbelt chat before Phase 2.

1. **The CLI does nothing when started through a link.** `src/cli.ts` runs `main` only when `import.meta.url` equals the resolved `process.argv[1]`. Node resolves links for the main module, so through a link they differ. Reproduced with a Windows junction: `node <junction>\cli.js --version` printed nothing and exited 0. npm starts every installed bin on macOS and Linux through a symlink (global install, `npx`, `node_modules/.bin`), so `blackbox init` would silently do nothing there.
2. **`rules test --tool PowerShell` ignores the command.** Only `bash` gets `{ command }`; PowerShell and Monitor get `{ file_path }`. `rules test "Remove-Item -Recurse -Force C:\Users\Dell\Documents" --tool PowerShell` prints "no matching rule", while the default `Bash` tool denies it. The event-building block in `src/commands/rules.ts` is a copy of Seatbelt's CLI code; Seatbelt now exports `rulesTestEvent` for it.

## Fix at the start of Phase 2 (commit as `fix: phase 1 review`)
1. Check that `../peritumai-agent-seatbelt/dist/index.d.ts` exports `rulesTestEvent` and that `formatRulesTest` takes `{ blackBox }`. If not, stop.
2. `rules test`: build the event with Seatbelt's `rulesTestEvent`, and call `formatRulesTest(..., { blackBox: true })`. Delete the copied mapping.
3. CLI entry: same fix as Seatbelt. `dist/cli.js` always runs `main`; `main` lives in its own module and the tests import it from there. Add the link test: `--version` through a symlink (macOS/Linux) or a directory junction (Windows, `fs.symlinkSync(target, link, 'junction')`).
4. README: replace the pitch "Your agent can't permanently delete anything, and you can prove what it did." It overclaims (snapshots have limits; the content guide forbids "guaranteed recovery"). Use the tagline from `docs/07`, "A flight recorder and seatbelt for AI coding agents.", and the honest sentence already in `--help`.
5. `docs/07`: add the async sentence from answer 1 below to the standard texts.

## Your questions
1. **"Method and limits" sentence:** accepted, slightly shorter. Append to the standard text in `docs/07`: "Recording-only hooks run in the background, so an event can be stored just after the one that followed it. The sequence number is the order in which events arrived." Phase 4 uses it.
2. **README pitch:** fix it now (fix item 4), not in Phase 5. It is the first thing a visitor reads, and the honesty rules apply from day one. The full README rewrite stays in Phase 5.
3. **`rules test` default tool `Bash`:** keep it, matching Seatbelt. With fix 2, `--tool PowerShell` works too. The help text mentions `--tool PowerShell` for Windows commands.

## Additions to Phase 2
1. **`hook` records events now (recording only).** `hook claude|cursor` parses stdin with Seatbelt's adapter and maps it to a `BlackBoxEvent`, with `hookEvent` and with masking and truncation. It appends the event and exits 0 with no output. No `decide`, no snapshot, no response yet; that is Phase 3. This gives the bench a real hook process to measure and lets the reviewer feed real payloads. Any error → exit 0, no output, and a `blackbox_error` event if possible. Store only the normalised fields, never `raw`. Don't store `user_email`, and for `beforeReadFile` store the path and size, not the content.
2. **`verify` must catch a cut-off tail.** If the last events (or the whole last day's file) are deleted, the remaining chain still checks out. Compare the last line with `HEAD`:
   - HEAD's seq greater than the last line's → problem `missing`, with HEAD's seq;
   - same seq, different hash → `edited`;
   - HEAD missing while log files exist → a warning, not a failure (HEAD rebuild is normal after a crash).

   Test: delete the last 3 lines, and separately the last file, and expect `missing`. The README limits text already says a full rewrite (HEAD included) isn't caught; that is what `anchor` is for.
3. **Bench (`scripts/bench.mjs`, `npm run bench`):** report three numbers on a 10,000-event log:
   - the in-process append median;
   - the spawned `node dist/cli.js hook claude` median and p95 (a real `PreToolUse`-shaped payload);
   - the same for a `PostToolUse` payload.
4. **Fixtures:** Claude and Agents Window payloads for every installed event (`docs/03`), each with a Windows backslash variant for path fields. Include the secret samples inside `tool_input`, `prompt` and `tool_response`, so the grep test covers the hook path, not only `appendEvents`.

## Go
Order:
1. The owner runs the Seatbelt chat (`../peritumai-agent-seatbelt/reports/review-2026-12-13.md`).
2. Then Black Box Phase 2, which starts: commit this file as `docs: owner answers phase 1`, then the fix above as `fix: phase 1 review`, then Phase 2 with the additions.

Never install hooks into this repo.
