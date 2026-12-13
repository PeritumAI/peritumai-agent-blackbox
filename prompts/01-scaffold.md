# Task 01 — Scaffold, CLI skeleton, config, terminal UI

Read `AGENTS.md`, `docs/01-PRODUCT-SPEC.md`, `docs/02-ARCHITECTURE.md`, `docs/04-DESIGN.md` §1.

## Do
1. `git init` (if needed). `package.json`: name `@peritumai/blackbox`, `type: module`, `bin: { "blackbox": "dist/cli.js", "pai-blackbox": "dist/cli.js" }`, `engines.node >= 22`, **one runtime dependency** `"@peritumai/seatbelt": "file:../peritumai-agent-seatbelt"` (Seatbelt must be built first — prompts 01–02 there). Dev: typescript, tsup, vitest, @types/node, eslint (+ typescript-eslint). Exact versions.
2. `tsconfig.json` strict, ES2022, NodeNext. `tsup` → single `dist/cli.js` with `#!/usr/bin/env node`; `content/*.json` bundled (import with `with { type: 'json' }` or read via `new URL(..., import.meta.url)` copied to dist — pick one and document).
3. `src/cli.ts`: tiny argument parser (subcommands, `--flag`, `--key value`, `--`), `--help` per command, `--version`. Commands as stubs: init, hook, log, verify, report, trash, rules, status, anchor, uninstall.
4. `src/core/paths.ts`: project root from Seatbelt's `findProjectRoot` (walk up to a `.git` directory or `gitdir:` file; never start git), `.blackbox/` paths, OS temp dir, user config dir (`%APPDATA%/peritumai-blackbox` or `~/.config/peritumai-blackbox`).
5. `src/core/config.ts`: Black Box settings from `content/blackbox-defaults.json` → user → project; brake rules via `seatbelt.loadRules` (don't duplicate its override logic). Unit tests.
6. `src/ui/term.ts`: colors + symbols per `docs/04-DESIGN.md`, `NO_COLOR`/`FORCE_COLOR`/TTY detection, UTF-8 fallback, width-aware truncate, `escapeForTerminal` (strip control chars from untrusted text).
7. `blackbox rules list` and `rules test` call Seatbelt's `loadRules`, `decide` (`blackBox: true` on test), `listedRules`, `rulesTable`, `rulesJson` and `formatRulesTest`. Same output as Seatbelt's own commands. Do not re-implement the table.
8. `src/core/clock.ts`: `now()`, injectable in tests (day boundaries, purge, the lock).
9. `LICENSE` (Apache-2.0 unmodified), `NOTICE` ("PeritumAI Agent Black Box\nCopyright 2026 Danilo Stojković\nUses PeritumAI Agent Seatbelt (Apache-2.0)."), `.gitignore` (incl. `.blackbox/`), `README.md` stays; add "Development" section.

## Acceptance checks
- [ ] `npm run build` → `node dist/cli.js --help` and `rules list` work on Windows and in Git Bash.
- [ ] `blackbox rules list` shows Seatbelt's 29 rules.
- [ ] `NO_COLOR=1` output has no ANSI codes (test).
- [ ] `npm ls --prod` shows only `@peritumai/seatbelt`.
- [ ] lint/test/build pass; committed (not pushed).
