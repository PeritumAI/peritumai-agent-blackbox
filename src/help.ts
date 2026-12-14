const LIMITS =
  'Black Box records what an agent reports through its hooks, blocks common dangerous commands, and keeps a 7-day trash for files it snapshots. The log is tamper-evident. Secrets are masked on a best-effort basis.';

const PAGES: Record<string, string> = {
  '': `Usage: blackbox <command> [options]

${LIMITS}

Commands:
  blackbox init [--claude] [--cursor] [--user] [--yes] [--strict] [--force]
  blackbox hook <agent> [event]
  blackbox log [--session id] [--since 2h] [--only blocked,asked,snapshot,error] [--json]
  blackbox verify [--quiet]
  blackbox report [--session id | --since 2h] [--out file] [--open]
  blackbox trash list|show|restore|purge
  blackbox rules list|test
  blackbox status
  blackbox anchor
  blackbox uninstall [--purge]

Options:
  --help      Show help
  --version   Show the version`,
  init: `Usage: blackbox init [--claude] [--cursor] [--user] [--yes] [--strict] [--force]

Add hooks so Black Box can record what the agent does and stop the most dangerous commands. Nothing leaves this computer.

  --claude   Claude Code
  --cursor   Cursor
  --user     User settings instead of the project
  --yes      Apply without asking
  --strict   Sync Claude hooks: onFailure block. Cursor: failClosed true. The default omits both.
  --force    Install even when Claude Code is older than 2.1.139`,
  hook: `Usage: blackbox hook <agent> [event]

Called by the agent. Not interactive. Prints a decision only when one is needed.`,
  log: `Usage: blackbox log [--session id] [--since 2h] [--only blocked,asked,snapshot,error] [--json]

Show the recorded timeline. --since accepts 30m, 2h, 1d, or an ISO time.`,
  verify: `Usage: blackbox verify [--quiet]

Check the hash chain. Exit 1 when it finds a problem.`,
  report: `Usage: blackbox report [--session id | --since 2h | --all] [--out file] [--open]

Write a self-contained HTML incident report.`,
  trash: `Usage: blackbox trash <list|show|restore|purge>

  list
  show <id>
  restore <id> [--to path] [--force]
  purge [--older 7d]`,
  'trash list': `Usage: blackbox trash list`,
  'trash show': `Usage: blackbox trash show <id>`,
  'trash restore': `Usage: blackbox trash restore <id> [--to path] [--force]`,
  'trash purge': `Usage: blackbox trash purge [--older 7d]`,
  rules: `Usage: blackbox rules <list|test>

  rules list [--json]
  rules test "<command>" [--tool Bash] [--cwd path] [--branch name] [--json]

list prints Seatbelt's rules. test dry-runs a command with snapshots enabled.
--tool defaults to Bash. Use --tool PowerShell for Windows commands.`,
  'rules list': `Usage: blackbox rules list [--json]

Print id, tool, action, severity and title in Seatbelt's layout.`,
  'rules test': `Usage: blackbox rules test "<command>" [--tool Bash] [--cwd path] [--branch name] [--json]

Dry-run a command. Prints Seatbelt's BLOCKED, ASKED, SNAPSHOT or OK line.
--tool defaults to Bash. Use --tool PowerShell for Windows commands.`,
  status: `Usage: blackbox status

Show whether hooks are installed, the log, and the trash.`,
  anchor: `Usage: blackbox anchor

Print the current seq, hash and time.`,
  uninstall: `Usage: blackbox uninstall [--purge]

Remove Black Box's hook entries. --purge also deletes .blackbox/ after a second confirmation.`,
};

export function helpText(command: string[]): string {
  const body = PAGES[command.join(' ')] ?? PAGES[''];
  return `@peritumai/blackbox — a flight recorder and seatbelt for AI coding agents\n\n${body}\n`;
}
