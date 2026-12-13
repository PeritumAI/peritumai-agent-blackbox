# Task 05 — Cursor adapter, docs, release prep

Read `docs/03-AGENT-HOOKS.md` §2 (**verify against current Cursor hooks docs first**; update the doc with differences).

## Do
1. Cursor via `seatbelt.agents.cursor` + `bridge.ts`: `parse(stdin, env)`. `beforeShellExecution` and `beforeMCPExecution` decide (`ask` works). `beforeReadFile` decides and logs path + size only (no ask: `respond` turns it into a deny). `preToolUse` matcher `^(Write|Delete)$` snapshots before the tool. `afterFileEdit` stores `reverse-edit` only when that edit had no `preToolUse`. Also install `afterShellExecution` and `afterMCPExecution`; the manual test drops one if it repeats `postToolUse`. `beforeSubmitPrompt` records the prompt (masked) and prints nothing. `stop` records. `respond(decision, event)` uses `user_message` and `agent_message`. Do not print `"permission": "allow"`. Empty stdout is the pass-through. Fail-open: exit 0 and print nothing. Check Agents Window async again; use it for recording-only events if the docs have it.
2. `blackbox init --cursor` / `uninstall` support for `.cursor/hooks.json` (merge, diff, fingerprint).
3. `trash restore` for `reverse-edit` items (apply reverse edits; refuse if the file changed since, unless `--force`).
4. Integration tests with Cursor fixture JSON for each event.
5. **README** (repo-facing): tagline, 30-second GIF placeholder, install (`npm i -g …` then `blackbox init --claude`), what gets blocked (table from rules), trash & restore, report, verify & anchor, limits (exact text), privacy (nothing leaves the machine), uninstall, contributing (new rule = new test row), licence, "by PeritumAI". Move starter-kit sections to `docs/STARTER-KIT.md`.
6. README links to Seatbelt's `docs/RULES.md` for the rule list (no copy here).
7. GitHub Actions CI: lint/test/build on ubuntu-latest, windows-latest, macos-latest (Node 22, 24 and 26 (every supported line)). Do not run it; do not add a publish workflow yet.
8. `npm pack --dry-run` and list the package contents (should be `dist/`, `content/`, README, LICENSE, NOTICE only).

## Acceptance checks
- [ ] Manual test in a throwaway repo with Cursor: shell `rm -rf ../x` denied; MCP destructive tool asked; file edit recorded and restorable; report shows the Cursor session.
- [ ] CI workflow present; `npm pack --dry-run` contents listed.
- [ ] README claims match the content guide (no "safe", "tamper-proof").
- [ ] lint/test/build pass; committed. **Do not push or publish** — owner reviews first.
