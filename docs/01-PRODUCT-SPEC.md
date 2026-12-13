# Product spec — PeritumAI Agent Black Box v1

## One line
A flight recorder and seatbelt for AI coding agents: it records everything, stops the worst commands, keeps deleted files for 7 days, and turns any session into an incident report.

## Who it's for
- **Primary:** developers and small teams using Claude Code or Cursor in agent mode on real repositories.
- **Secondary:** tech leads and freelancers who must explain to a client or boss what an agent did; security people investigating an agent incident.
- **Not for (v1):** enterprise fleets with central policy (Pro, later).

## The problem
- Coding agents run shell commands, edit and delete files, push code and deploy. Well-publicised incidents include agents deleting databases, wiping directories and force-pushing over work.
- Agents' own logs are scattered, editable, often contain secrets, and are not built as evidence.
- Existing blocking hooks (e.g. Destructive Command Guard, bash-guard, guardhook) block commands but don't record evidence or offer undo.

## What v1 does (free, open source, local)
1. **`blackbox init`** — installs hooks for Claude Code (project `.claude/settings.json`) and, from prompt 05, Cursor (`.cursor/hooks.json`); creates `.blackbox/` with config; adds it to `.gitignore`; shows the diff before writing.
2. **Recorder** — every session start, prompt, tool call (before + after), decision, stop: appended to a **hash-chained JSONL log** in `.blackbox/log/`. Secrets masked first (PeritumAI Protect patterns).
3. **Brakes (from PeritumAI Agent Seatbelt)** — Seatbelt's engine decides `allow` / `ask` / `deny` / `none` (there is no `snapshot` decision). Snapshots are `snapshotTargets`, and only when Black Box calls `decide` with `blackBox: true`. Rules live in Seatbelt's `content/default-rules.json`. Examples: `rm -rf` outside the project, `git push --force` to main, `terraform destroy`, prod deploys, `DROP DATABASE`, `curl | sh`, edits to the agent's own hook config. Reading `.env` asks on Claude (`SB-READ-SECRETS`). On Cursor `beforeReadFile` that hook cannot ask, so the same rule denies and the message says why.
4. **7-day trash** — before an allowed delete, overwrite or destructive git command, the affected files (or a git patch) are copied to `.blackbox/trash/`; `blackbox trash restore <id>` puts them back.
5. **`blackbox log`** — readable timeline in the terminal (filter by session, decision, tool).
6. **`blackbox verify`** — checks the hash chain and reports the first broken or missing entry.
7. **`blackbox report`** — self-contained HTML incident report for a session or time range (print → PDF): timeline, blocked/asked actions, files changed, trash items, chain status.
8. **`blackbox status`** — hooks installed? hook config unchanged since init? log size, trash size, last event.
9. **`blackbox anchor`** — prints the current head hash + seq so you can paste it into a ticket, commit message or email (cheap external anchor).
10. **`blackbox uninstall`** — removes the hooks (shows diff), keeps or deletes `.blackbox/` on request.

## What v1 does NOT do
- No central/team server, no cloud upload, no dashboards (Pro).
- No guarantee against a determined agent or attacker; no kernel-level sandboxing.
- No signed timestamps (Pro: RFC 3161 or similar).
- Agents other than Claude Code and Cursor (later).

## Free vs Pro (Pro only after traction)
| Free (open source, local) | Pro (team, SaaS) |
|---|---|
| Recorder, brakes, trash, masking, verify, report, anchor | Team dashboard: all developers' logs, search, retention |
| Default + custom rules per project | Central rules ("no agent may deploy to prod") pushed to all machines |
| HTML/PDF incident report | Alerts (Slack/email) on blocked or risky actions |
| | Signed, time-stamped reports for clients, insurers, disputes |
| | Compliance export (who/what/when for ISO 42001 or client audits) |

Price idea (guess): €8–15 per developer per month.

## Success signals (30 days)
300+ GitHub stars or 500+ npm installs, or teams asking for shared logs/central rules.

## Guardrails
- Fail open on our own bugs: exit 0 and print nothing (no decision), except rules marked `failClosed`, which deny. `init` omits Claude `onFailure` and Cursor `failClosed`. `init --strict` writes `"onFailure": "block"` on sync Claude hooks only, and `"failClosed": true` on Cursor hooks. Timeout is 10 either way.
- Honest wording about limits (content guide).
- Logs and trash never leave the machine; secrets masked before writing.
