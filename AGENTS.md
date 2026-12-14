# AGENTS.md — instructions for the coding agent (Cursor)

> **Start here:** `CURSOR-INSTRUCTIONS.md` is the master instruction file (phases, kickoff prompt, acceptance checks, report format). It wins over `prompts/` when they differ; `docs/` win on wording, logic and data.

You are building **PeritumAI Agent Black Box**: a Node.js + TypeScript CLI that plugs into AI coding agents' hooks (Claude Code first, then Cursor), records every event in a hash-chained local log, applies **PeritumAI Agent Seatbelt's** brakes (imported from `@peritumai/seatbelt` — never re-implement rules, shell parsing, masking or agent parsing here), snapshots files into a 7-day trash before they are deleted or overwritten, masks secrets, and generates an HTML incident report. Read before any task:

1. `docs/01-PRODUCT-SPEC.md`
2. `docs/02-ARCHITECTURE.md`
3. `docs/03-AGENT-HOOKS.md` — hook I/O formats. **Verify them against the official docs before relying on them**; if they differ, follow the official docs and note the difference.
4. `docs/04-DESIGN.md` (+ `design/tokens.css` for the report palette)
5. `docs/05-LOG-AND-TRASH.md` — implement exactly; unit-tested. `docs/06-BRAKES-FROM-SEATBELT.md` — how to use the Seatbelt library.
6. `docs/07-CONTENT-GUIDE.md`
7. The current task file in `prompts/`.

**Important while developing:** you (the coding agent) may yourself be running under hooks. Never install Black Box hooks into *this* repository's own agent config. Test in temporary directories created by the tests.

## Stack (do not change without asking)
- Node ≥ 22 (develop on the current Active LTS, 24 or newer; Node 20 reached end of life on 2026-04-30), TypeScript strict, ESM. **One runtime dependency: `@peritumai/seatbelt`** (during development `"file:../peritumai-agent-seatbelt"`, pinned exact version at release). Otherwise Node built-ins only.
- Build: `tsup` (or esbuild) → single `dist/cli.js` with shebang. Dev deps only: typescript, tsup, vitest, @types/node, eslint.
- Tests: Vitest; integration tests spawn `node dist/cli.js` with fixture JSON on stdin, inside `fs.mkdtemp` directories.
- Cross-platform: Windows (PowerShell, Git Bash), macOS, Linux. Paths via `path`, never string concatenation; handle `\` and `/`.

## Commands
`npm run build` · `npm test` · `npm run lint` (eslint + `tsc --noEmit`) · `npm run dev -- <args>` (tsx or build+run)

## Project layout (target)
```
content/            blackbox-defaults.json   (trash, lock, truncation; rules come from Seatbelt)
src/
  cli.ts            argument parsing (own small parser), command dispatch
  commands/         init, hook, log, verify, report, trash, rules, status, anchor, uninstall
  agents/           bridge.ts   (Seatbelt AgentEvent → BlackBoxEvent; uses seatbelt's agents.* for parsing and responses)
  core/             events.ts, chain.ts, lock.ts, store.ts, trash.ts, config.ts, paths.ts, clock.ts
  report/           html.ts (self-contained HTML from events), styles.ts (tokens inlined)
  ui/               term.ts (colors, symbols; respects NO_COLOR and non-TTY)
tests/
```

## Hard rules
- A hook call must **never crash the agent's session**: on any internal error → log a `blackbox_error` event if possible, print nothing, exit 0 (fail-open, no decision) — except for rules marked `failClosed: true`, where we deny. Document every fail-open path. Printing `allow` would skip the user's own permission prompt.
- Hook calls that do not snapshot finish in < 1 s worst case. A call that snapshots may take up to the snapshot budget (`snapshotBudgetMs`, default 4 s, at most 7 s). Lock wait max 2 s, then write to `pending/` and allow.
- Never write secrets to disk unmasked. Masking happens before hashing and writing.
- Never send anything over the network. No telemetry.
- Never modify files outside `.blackbox/` and the agent config files that `init`/`uninstall` manage (and only after showing the diff and asking, unless `--yes`).
- Files under ~250 lines; commit after each task; **do not push**.

## Definition of done
lint/test/build pass · acceptance checks ✓/✗ · tested on Windows and one Unix (CI matrix later) · summary + deviations + open questions.
