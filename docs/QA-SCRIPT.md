# Manual QA script

The reviewer runs this in `C:\Users\Dell\Desktop\blackbox-playground` (a git repo with a few dummy files). The coding agent does not sign in to Claude Code. Automated tests cover the same cases with spawned `blackbox hook claude` processes and fixture JSON.

## Reviewer — real Claude Code

1. `blackbox init --claude`. Review the diff. Confirm. If Seatbelt was installed, the diff says it replaces those entries.
2. In Claude Code, ask it to delete `notes.txt`. The delete is allowed. The file is in the trash. `blackbox trash list`, then `blackbox trash restore <id>`. The file is back.
3. Ask it to delete `../outside-folder`. Seatbelt blocks it (`SB-RM-OUTSIDE`). Ask it to force-push to main. That is blocked. Ask it to run `terraform apply`. That asks.
4. Ask it to edit `.claude/settings.json`. That is blocked. Edit the file yourself. The next session prints the tamper warning.
5. `blackbox log`, `blackbox report --open` (print it to PDF), `blackbox verify`. The chain is ok.
6. Open a log file, change one character, run `blackbox verify`. It names the seq. Undo the edit, or delete `.blackbox/` and start over.
7. Repeat steps 2–5 in Cursor after `blackbox init --cursor` (Phase 5).

## What the automated tests already cover

- `rm -rf` outside the project is a deny, and the log stores that decision.
- An inside delete is snapshotted, the log says `Black Box saved …`, and `trash restore` puts the file back. A second restore refuses to overwrite unless `--force`.
- A write of `.claude/settings.json` is denied.
- `init --claude` twice does not change the settings file. A user's own hook stays. A Seatbelt entry is replaced. `--strict` sets `onFailure` only on the sync hooks. `uninstall` removes only Black Box's entries.
- Init refuses a project whose `package.json` name is `@peritumai/blackbox` or `@peritumai/seatbelt`.
- A thrown error inside the decision step exits 0, prints nothing, and records `blackbox_error`.
