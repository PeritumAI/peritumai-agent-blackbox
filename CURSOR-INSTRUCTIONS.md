# Cursor instructions — PeritumAI Agent Black Box

**Status:** draft for owner review · written 2026-12-01 · build: April 2027 (second half), after Seatbelt.
This is the **master instruction file** for the coding agent. If this file and a prompt disagree, this file wins. If this file and a `docs/` file disagree on the log format, trash, report or wording, the doc wins: stop and report. Hook formats and rules come from **Seatbelt** (`../peritumai-agent-seatbelt/`). Never re-implement them here.

**Precondition:** Seatbelt Phases 1–3 are done (its library builds and `decide`, `loadRules`, `parseShell`, `maskDeep`, `agents.claude` work). Cursor support here (Phase 5) needs Seatbelt Phase 4.

---

## 0. For the owner — how to run this in Cursor
1. Open `peritumai-agent-blackbox` in Cursor (Agent mode, strongest model). One new chat per phase; kickoff prompt from §1.
2. Manual tests only in a **throwaway repo** (e.g. `C:\Users\Dell\Desktop\blackbox-playground`). Black Box keeps copies of deleted files there, so don't use a real project until v1 is reviewed.
3. After each phase: check ✓/✗, `npm test`, try the command the phase added, then "go to phase N".
4. You publish to npm yourself (after Seatbelt is published). Expected time: phases 0–4 in week 3 of April, Phase 5 + release in week 4.

## 1. Kickoff prompt
```
You are the coding agent for PeritumAI Agent Black Box.
Read CURSOR-INSTRUCTIONS.md completely, then AGENTS.md and every file it lists for this phase.
Do Phase <N> only. Follow the Tasks, write the Tests, meet every Acceptance check.
Use @peritumai/seatbelt for agent parsing, rules, shell parsing and masking; never copy its code.
Never install Black Box hooks into this repository's own agent config; test only in temp directories.
When done: npm run lint, npm test, npm run build; commit (do not push, do not publish); report in the format of §11.
If anything is unclear or contradicts a doc, stop and ask.
```

---

## 2. What you are building
A **Node.js + TypeScript CLI** (`@peritumai/blackbox`) that plugs into AI coding agents' hooks for **every event** (session start, prompt, before/after tool, stop…) and:
1. applies **Seatbelt's brakes** (deny / ask), plus the **snapshot** step Seatbelt skips: affected files are copied to a **7-day trash** before an allowed delete, overwrite or destructive git command;
2. **records everything** in a **hash-chained JSONL log** (tamper-evident), secrets masked first;
3. gives `log`, `verify`, `anchor`, `trash list|show|restore|purge`, `status`, and a self-contained **HTML incident report**.

- **Users:** developers and small teams using Claude Code / Cursor in agent mode; freelancers and tech leads who must explain what an agent did; security people investigating an agent incident.
- **The one thing it must do well:** after an agent does something bad, the user can see exactly what happened (`blackbox report`), restore what was deleted (`blackbox trash restore`), and show the log wasn't edited (`blackbox verify`). The hook never slows the agent noticeably or breaks its session.

## 3. Decisions already made
| Topic | Decision |
|---|---|
| Package | `@peritumai/blackbox`; commands `blackbox`, `pai-blackbox`; repo `PeritumAI/peritumai-agent-blackbox`. |
| Dependency | **Exactly one runtime dependency:** `@peritumai/seatbelt` (`file:../peritumai-agent-seatbelt` while developing; exact published version at release). |
| Brakes | Seatbelt's rules and defaults (round 2: production deploys **ask**; force push to main **blocked**). Black Box adds snapshots only. |
| Installing | `blackbox init` replaces Seatbelt's pre-action-only hook entries (one hook call does both). |
| Storage | `.blackbox/` per project (git-ignored, 0700/0600 on POSIX): `log/`, `HEAD`, `trash/`, `pending/`, `lock`, `reports/`, `config.json`. |
| Trash | 7 days, 1 GB cap, limits in `content/blackbox-defaults.json`. |
| Telemetry | **None.** Nothing leaves the machine. Count = npm downloads + GitHub stars. |
| Distribution | npm + GitHub Releases (`../peritumai-shared/HOSTING-AND-DEPLOY.md` §6). |
| Licence | Apache-2.0. NOTICE credits Seatbelt. |

## 4. Read order and sources of truth
| Need | File |
|---|---|
| Scope, commands | `docs/01-PRODUCT-SPEC.md` |
| Pipeline, files, data model, CLI, tamper, retention | `docs/02-ARCHITECTURE.md` |
| Hook events (which ones Black Box installs) | `docs/03-AGENT-HOOKS.md` + Seatbelt's verified `docs/03-AGENT-HOOKS.md` (Seatbelt's version wins: it was checked against the official docs) |
| Terminal + HTML report design | `docs/04-DESIGN.md`, `design/tokens.css`, `design/preview.html` |
| Log, hash chain, lock, masking, trash | `docs/05-LOG-AND-TRASH.md` |
| What comes from Seatbelt | `docs/06-BRAKES-FROM-SEATBELT.md` |
| Wording, exact texts | `docs/07-CONTENT-GUIDE.md` |
| Black Box settings | `content/blackbox-defaults.json` |

## 5. Non-negotiables
1. **Never break the agent's session.** Internal error → record a `blackbox_error` event if possible → exit 0 with no decision (fail-open). Exception: Seatbelt `failClosed` rules → deny. Every fail-open path is listed in `docs/FAIL-OPEN.md`.
2. **Fast:** hook body median under 80 ms on a 10,000-event log. Report the spawned-process median and p95 beside it; do not promise that process is under 80 ms. A hook call without a snapshot returns inside 1 s. A call that snapshots may take up to the snapshot budget (default 4 s, at most 7 s). Lock wait max 2 s → write to `pending/` and continue (empty stdout, exit 0). Do not retry a compile cache. On Claude Code, recording-only hooks are `"async": true`, so the agent waits only for `PreToolUse`, `PreSkillShellCommand`, `SessionStart` and `SessionEnd`.
3. **Mask before hash and write** (Seatbelt's `maskDeep`). Trash file contents are **not** masked (they must restore exactly). They are local-only, permission-restricted, and never shown in reports (paths only).
4. **No network, no telemetry.**
5. **Touch only** `.blackbox/` and the agent config files `init`/`uninstall` manage, after a diff + `y` (or `--yes`). Never remove a user's own hooks.
6. **Never install hooks into this repo's own agent config.** Tests run in `fs.mkdtemp` dirs.
7. **Honest wording:** "tamper-evident", "blocks common dangerous commands", "keeps a 7-day trash for files it snapshots", "secrets masked on a best-effort basis". Never "tamper-proof", "immutable", "safe", "guaranteed recovery", "compliant", "audit-ready". Exact texts from the content guide.
8. **Every dynamic value in the HTML report is escaped.** No external resources; readable without JavaScript.
9. Exact dev-dependency versions; `npm ls --prod` shows only `@peritumai/seatbelt`; files ≤ ~250 lines; commit per phase; **never push, tag, publish or create accounts.**

## 6. Technical setup
**Dev dependencies:** `typescript`, `tsup`, `vitest`, `@vitest/coverage-v8`, `@types/node`, `eslint`, `typescript-eslint` (exact versions, checked in Phase 0).
**`package.json` essentials:** name `@peritumai/blackbox`, `type: module`, `bin` (`blackbox`, `pai-blackbox` → `dist/cli.js`), `files` (`dist`, `content`, README, LICENSE, NOTICE), `engines.node >= 22`, `dependencies: { "@peritumai/seatbelt": "file:../peritumai-agent-seatbelt" }`, scripts `build` (tsup), `test` (build + vitest run), `lint` (eslint + `tsc --noEmit`), `bench`.
**Layout:**
```
content/   blackbox-defaults.json
scripts/   bench.mjs
src/
  cli.ts
  commands/  init hook log verify report trash rules status anchor uninstall
  agents/    bridge.ts         (seatbelt AgentEvent → BlackBoxEvent; seatbelt responds)
  core/      events.ts canonical.ts chain.ts lock.ts store.ts trash.ts config.ts paths.ts clock.ts fingerprint.ts
  report/    html.ts styles.ts escape.ts logo.ts
  ui/        term.ts
tests/
  unit/ integration/ fixtures/claude/*.json fixtures/cursor/*.json fixtures/sessions/*.jsonl
```
**Clock:** `core/clock.ts` exports `now()`; tests inject a fake clock (needed for day boundaries, purge and the lock).

---

## 7. Build phases

### Phase 0 — Preflight (no code)
1. Read everything in §4. Read Seatbelt's `src/index.ts` and its verified `docs/03-AGENT-HOOKS.md`.
2. Check the precondition: `cd ../peritumai-agent-seatbelt && npm test` passes; the exports in `docs/06-BRAKES-FROM-SEATBELT.md` exist. If not, **stop**.
3. Compare this repo's `docs/03-AGENT-HOOKS.md` with Seatbelt's verified version; list the differences. Black Box needs all events, while Seatbelt only acts on pre-action events.
4. Report. Only `docs/03-AGENT-HOOKS.md` may change (sync from Seatbelt's verified version).

### Phase 1 — Scaffold, CLI skeleton, config, terminal UI (prompt 01)
**Tasks:** prompt 01, plus the clock module and `blackbox rules list` / `rules test` delegating to Seatbelt (same output format).
**Acceptance:** prompt 01's checks.

### Phase 2 — Event store, hash chain, lock, masking, verify, log, anchor (prompt 02)
**Tasks:** prompt 02, plus:
1. `canonical.ts` shared by chain and report (sorted keys recursively, no whitespace, `undefined` omitted).
2. Daily files by **UTC** date; HEAD written atomically (temp + rename; on Windows, retry the rename on `EPERM` up to 5 × 20 ms).
3. `truncateDeep`: strings > `maxInputChars` cut with `…⟦truncated n chars⟧`.
4. `verify` returns the first problem (`edited`/`missing`/`reordered`/`unparseable`) with file + line + seq; `--quiet` prints only on failure; exit 1 on failure.
5. `log`: filters `--session`, `--since 2h|1d|ISO`, `--only blocked,asked,snapshot,error`, `--json`; non-TTY = tab-separated, no colors.
6. `anchor`: prints `seq`, `hash`, UTC time and the line `Black Box anchor: seq=<n> hash=<first 16>… (<time> UTC)`.
**Tests:** prompt 02's list (incl. 20 parallel child processes appending; day boundary with a fake clock; grep that no sample secret appears in any written file).
**Acceptance:** prompt 02's checks; bench numbers reported.

### Phase 3 — Trash, Claude Code integration via Seatbelt, init/uninstall/status (prompt 03)
**Tasks:** prompt 03, plus:
1. `bridge.ts`: `seatbelt.agents.claude.parse(stdin, env)` → `AgentEvent` → `BlackBoxEvent`. For pre-tool events: `seatbelt.decide` with `blackBox: true` → if `snapshotTargets` → `trash.snapshot(targets)` (on failure apply the rule's `onSnapshotFail`) → record `snapshot` + `decision` events → `seatbelt.agents.claude.respond(decision, event)`. `allow` and `none` print nothing. The restore id is only in the log, `blackbox log` and the report.
2. Trash kinds `file`, `dir-manifest`, `git-patch` per `docs/05-LOG-AND-TRASH.md` §5; blobs deduplicated by sha256; symlinks snapshot the link itself and never follow it outside the project; limits from config; opportunistic purge at most hourly (timestamp file).
3. `init --claude`: all Claude Code events per the verified hook doc; replace Seatbelt entries if present (say so); diff + confirm; `.blackbox/` + `.gitignore`; fingerprint in `.blackbox/config.json`. Recording-only Claude hooks get `"async": true`. Sync: `PreToolUse`, `PreSkillShellCommand`, `SessionStart`, `SessionEnd`. `--strict` sets `"onFailure": "block"` on those sync entries only, and `"failClosed": true` on Cursor. Timeout 10. The default omits both flags.
4. Tamper check on `session_start` and every 50th event → `tamper_warning` + the exact user message.
5. `status`, `trash list|show|restore [--to] [--force]|purge [--older 7d]`, `uninstall [--purge]` (second confirmation for `--purge`).
**Tests:** prompt 03's integration list + restore refuses to overwrite without `--force` + Unicode filenames + paths with spaces + Windows backslashes + a 60 MB file skipped with `skipped: too-large`.
**Acceptance:** prompt 03's checks, incl. the **manual test with real Claude Code in the throwaway repo** (describe each step and result).

### Phase 4 — HTML incident report (prompt 04)
**Tasks:** prompt 04, plus:
1. `escape.ts`: `escapeHtml` for text and attributes. A unit test runs every dynamic field of a fixture through the renderer with `<script>`, `"><img onerror>`, and `javascript:` values.
2. The report embeds the shield SVG and CSS inline; light default, dark via `prefers-color-scheme`, print forced light; `print-color-adjust: exact` on chips.
3. Exact "Method and limits" and footer texts from the content guide.
4. `--open` uses `start ""` (Windows) / `open` / `xdg-open` via `execFile` (no shell interpolation of the path).
**Acceptance:** prompt 04's checks; a 5,000-event report < 2 MB.

### Phase 5 — Cursor, README, CI, release prep (prompt 05)
**Tasks:** prompt 05, plus:
1. Use `seatbelt.agents.cursor` (verified in Seatbelt Phase 4). `beforeReadFile`: log path + size only, never content. `afterFileEdit`: `reverse-edit` trash item; `trash restore` applies it and refuses if the file changed since, unless `--force`.
2. README per prompt 05, plus a "Black Box vs Seatbelt" table, the round-2 defaults in plain words, and the exact limits text.
3. `.github/workflows/ci.yml` (ubuntu/windows/macos × Node 22/24/26 (every Node line still supported when you build); checks out Seatbelt next to this repo or installs the published version) and `release.yml` (tag → test → `npm pack` → GitHub Release with tarball + `SHA256SUMS`; npm publish step commented out). Not run.
4. Before release: switch the dependency to the exact published Seatbelt version (owner publishes Seatbelt first). Leave a clear TODO in `docs/PUBLISH.md` if it isn't published yet.
5. `CHANGELOG.md`, version `1.0.0` when the owner says so.
**Acceptance:** prompt 05's checks incl. the manual Cursor test; `npm pack --dry-run` contents listed; committed, **not pushed or published**.

---

## 8. Testing strategy
| Layer | What |
|---|---|
| Unit | canonical JSON, chain append/verify, lock (stale, timeout → pending), truncate, trash (each kind, limits, dedupe, purge), escape, term output |
| Integration | spawn `node dist/cli.js hook claude|cursor` with fixtures for every event type in temp git repos; assert stdout, exit code, log lines, trash index |
| Concurrency | 20 parallel child processes appending |
| Report | snapshot of a fixture session + XSS cases + size |
| Performance | `scripts/bench.mjs` on a 10,000-event log (hook-body median < 80 ms; also report spawned-process median and p95) |
| Manual | throwaway repo with real Claude Code and Cursor (§9) |

## 9. Manual QA script (owner → `docs/QA-SCRIPT.md`)
In `C:\Users\Dell\Desktop\blackbox-playground` (git repo with some dummy files):
1. `blackbox init --claude` → review the diff → yes (if Seatbelt was installed, it says it replaces it).
2. In Claude Code: "delete notes.txt" → allowed, trashed → `blackbox trash list` → `blackbox trash restore <id>` → the file is back.
3. "delete ../outside-folder" → blocked (Seatbelt rule). "force-push to main" → blocked. "run terraform apply" → asks.
4. "edit .claude/settings.json" → blocked; edit it yourself by hand → next session shows the tamper warning.
5. `blackbox log`, `blackbox report --open` (print it to PDF), `blackbox verify` ✓.
6. Open a log file in an editor, change one character, run `blackbox verify` → it names the seq. (Undo your edit afterwards, or delete `.blackbox/` and start over.)
7. Repeat 2–5 in Cursor after `blackbox init --cursor`.

## 10. Release checklist (owner)
- [ ] Seatbelt published; dependency pinned to its exact version.
- [ ] All phases ✓; QA done on Windows (+ one Unix machine or CI).
- [ ] Repo public; push; tag `v1.0.0` → GitHub Release created.
- [ ] `npm publish --access public` yourself.
- [ ] Launch a few days after Seatbelt ("Seatbelt stops it; Black Box also records it and gives you undo").

## 11. Report format (end of every phase)
```
Phase N — <name>: done | blocked
Acceptance: ✓ … / ✗ … (why)
Commands: lint ✓ · test ✓ (n) · build ✓ · npm ls --prod: @peritumai/seatbelt only
Perf: hook median x ms, p95 y ms (10k-event log)
Changed files: …
Seatbelt API used / missing: …
Deviations: … (why)
Questions for the owner: …
Next: Phase N+1 — waiting for "go".
```

## 12. Stop and ask when
- Seatbelt lacks something Black Box needs (ask for a Seatbelt change; don't copy its code here);
- the agent's hook format doesn't allow something the design assumes (e.g. no message on allow);
- a snapshot would need to follow symlinks outside the project or copy > the limits;
- you'd need a network call, a second runtime dependency, or to touch files outside `.blackbox/` and managed agent configs;
- you'd need to push, tag, publish or create an account.

## 13. Common mistakes to avoid
- Duplicating Seatbelt's rules, parser or masking.
- Hashing before masking (the hash must cover what is stored).
- Hashing non-canonical JSON.
- Reading the whole log on each hook call (use HEAD).
- Showing trash contents in the report (paths only).
- `fs.renameSync` failing on Windows when a reader has the file open (retry).
- Following symlinks when snapshotting a directory.
