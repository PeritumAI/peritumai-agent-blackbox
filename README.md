# PeritumAI Agent Black Box

A flight recorder and seatbelt for AI coding agents.

Black Box records what an agent reports through its hooks, blocks common dangerous commands, and keeps a 7-day trash for files it snapshots. The log is tamper-evident. Secrets are masked on a best-effort basis.

<!-- 30-second GIF: an agent deletes a folder, `blackbox trash restore` puts it back, and `blackbox report` opens. Not recorded yet. -->

## Requirements

- Node.js 22 or newer
- Claude Code 2.1.139 or later, for `blackbox init --claude`
- Cursor with Agents Window hooks (`hooks.json` version 1), for `blackbox init --cursor`. The [hooks page](https://cursor.com/docs/hooks) does not name a minimum app version.

**Cursor support is experimental.** It is tested with recorded Cursor hook events. It is not yet confirmed in a live Cursor session. Claude Code support is tested live.

## Install

The package is not on npm yet. When it is:

```bash
npm install -g @peritumai/blackbox
blackbox init --claude
blackbox init --cursor
```

`init` shows a diff and waits for yes. `--yes` skips the question. Hooks are written only in the project you are in (or your user config with `--user`). Nothing is installed into this repository by the tests.

## What gets blocked

Brakes are Seatbelt's. Black Box does not keep a second copy of the rule list. The full list is [Seatbelt's docs/RULES.md](https://github.com/PeritumAI/peritumai-agent-seatbelt/blob/main/docs/RULES.md).

Two defaults, in plain words:

- A production deploy asks.
- A force push to main is blocked.

| Action | What happens |
|---|---|
| Delete outside the project, wipe a disk, drop a database, destroy infrastructure | Blocked |
| Force push to a branch other than main, production deploy, destructive SQL | Asked |
| Delete or overwrite inside the project | Allowed, and the previous bytes go to the trash first |

## Black Box and Seatbelt

| | Seatbelt | Black Box |
|---|---|---|
| Brakes | The rules above | The same rules, imported |
| Record | The blocked line | Every hook event, in a hash-chained log |
| Undo | No | 7-day trash, including a reverse of an edit that had no before-hook |
| Report | No | One HTML file |

## Trash and restore

```bash
blackbox trash list
blackbox trash restore <id>
blackbox trash restore <id> --force
```

A copied file is written back to its old path. If that path already exists, restore stops until `--force`. A reverse edit is the previous text of a search-and-replace. Restore puts that text back, and stops if the file changed again, until `--force`.

## Report, verify, anchor

```bash
blackbox report
blackbox verify
blackbox anchor
```

`report` writes one HTML file under `.blackbox/reports/`. `verify` checks the hash chain. `anchor` prints the current head hash so you can store it somewhere else.

## Limits

Snapshots have a size and time limit. Files and folders that are too large are not copied, and the agent is asked first. When Claude Code runs without a window (`claude -p`), it stops background hooks as it exits, so a few recording-only events at the end of a session can be missing.

A single file over 50 MB is not copied. A directory over 20,000 files or 500 MB is not copied. Snapshots in one hook call share 4 seconds, and that budget is at most 7 seconds.

Cursor recording hooks are not async. The Agents Window hooks page has no async field, so those events wait for the hook process.

## Privacy

Nothing leaves this computer. There is no telemetry. The log, the trash, and the report stay in `.blackbox/`.

## Uninstall

```bash
blackbox uninstall
blackbox uninstall --purge
```

`uninstall` removes Black Box's hook entries and leaves yours. `--purge` also deletes `.blackbox/` after a second confirmation.

## Contributing

A new brake is a new rule and a new test row in [Seatbelt](https://github.com/PeritumAI/peritumai-agent-seatbelt), not a copy of that rule here. Build notes for this repository are in `docs/STARTER-KIT.md` and `AGENTS.md`.

Apache-2.0.

by PeritumAI
