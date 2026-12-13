# Task 03 — Trash, Claude Code integration (via Seatbelt), init/uninstall/status

Read `docs/03-AGENT-HOOKS.md` §1, `docs/05-LOG-AND-TRASH.md` §5, `docs/06-BRAKES-FROM-SEATBELT.md`.

## Do
1–2. (Moved to Seatbelt.) Use `seatbelt.decide` and `seatbelt.agents.claude`; don't copy their code.
3. `src/core/trash.ts`: snapshot kinds `file`, `dir-manifest`, `git-patch`; dedupe blobs; `index.jsonl`; limits from config; `restore(id, { to, force })`; `purge(now)`; opportunistic purge at most hourly.
4. `src/agents/bridge.ts`: `seatbelt.agents.claude.parse(stdin, env)` → `AgentEvent` → `BlackBoxEvent`(s). For `PreToolUse` and `PreSkillShellCommand`: `decide` with `blackBox: true`, snapshot `snapshotTargets`, then `agents.claude.respond(decision, event)`. `allow` and `none` print nothing (no snapshot sentence on the agent response; the restore id stays in the log). Other installed events record only and print nothing. Fail-open: try/catch → `blackbox_error` → exit 0 and print nothing, except `failClosed` rules, which deny.
5. `blackbox hook claude`: reads all stdin (with 2 s safety timeout), runs the adapter, appends events under lock.
6. `blackbox init --claude [--user] [--yes] [--strict]` (if Seatbelt hook entries exist, replace them and say so): resolve absolute node + cli paths; build hook entries (`docs/03-AGENT-HOOKS.md`); **merge** into existing settings JSON (preserve everything else, formatting 2 spaces); show unified diff; confirm; write; create `.blackbox/` + `.gitignore` entry; store sha256 fingerprint of the settings file in `.blackbox/config.json`. Recording-only Claude hooks get `"async": true`. Sync (no `async`): `PreToolUse`, `PreSkillShellCommand`, `SessionStart`, `SessionEnd`. `--strict` writes `"onFailure": "block"` on those sync entries only, and `"failClosed": true` when `--cursor` is used. Timeout 10. Default omits both flags.
7. `blackbox uninstall [--purge]`: remove only our hook entries (diff + confirm); `--purge` deletes `.blackbox/` after a second confirmation.
8. `blackbox status`: hooks installed? fingerprint matches? log events, chain status (fast check of last 100), trash size, last event time.
9. Tamper check on `SessionStart` and every 50th event → `tamper_warning` event + message.
10. `blackbox trash list|show|restore|purge`, `blackbox rules test "<cmd>"`.
11. Integration tests: spawn `node dist/cli.js hook claude` with fixture JSON for every event type in a temp project (with a temp git repo for git rules); assert stdout/exit code and the log.

## Acceptance checks
- [ ] `blackbox rules test "rm -rf ../x"` prints Seatbelt's deny + SB-RM-OUTSIDE (delegated).
- [ ] Manual test in a **throwaway repo** with real Claude Code: ask it to `rm -rf ../somefolder` → blocked; ask it to delete a file in the project → trashed and restorable; ask it to edit `.claude/settings.json` → blocked; `blackbox log` shows all of it.
- [ ] `init` twice is idempotent; `uninstall` leaves other hooks untouched (test with a settings file that has a user's own hook).
- [ ] A thrown error inside the adapter → session continues (exit 0), `blackbox_error` logged.
- [ ] Hook body median < 80 ms on a 10,000-event log (report it). Also report the spawned-process median and p95. Do not promise the process is under 80 ms. From this phase, the bench also reports processes the agent waits for per tool call: Claude 1 (`PreToolUse`).
- [ ] lint/test/build pass; committed.
