# Starter kit

This is the original README for people building Black Box from the kit. The repository README is the product page.

# PeritumAI Agent Black Box — starter kit (v1, April 2027)

> A free, open-source **flight recorder for AI coding agents** (Claude Code first, then Cursor, then more). It records everything the agent does in a **tamper-evident, hash-chained log**, **includes PeritumAI Agent Seatbelt's brakes** (`rm -rf` outside the project, force push to main, `terraform destroy`, dropping databases — via the `@peritumai/seatbelt` library), keeps **deleted and overwritten files in a 7-day trash**, masks secrets in the log with PeritumAI Protect's patterns, and turns a session into an **incident report** (HTML → PDF).

A flight recorder and seatbelt for AI coding agents. Black Box records what an agent reports through its hooks, blocks common dangerous commands, and keeps a 7-day trash for files it snapshots. The log is tamper-evident. Secrets are masked on a best-effort basis.

The command-line scaffold lives in `src/`. Build and test it from Development below.

## What's in here

| Path | What it is |
|---|---|
| `AGENTS.md`, `.cursor/rules/` | Standing instructions and rules for Cursor. |
| `docs/01-PRODUCT-SPEC.md` | What v1 is and isn't; free vs paid; signals. |
| `docs/02-ARCHITECTURE.md` | How it hooks into agents, the event pipeline, files on disk, data model, CLI commands. |
| `docs/03-AGENT-HOOKS.md` | Claude Code and Cursor hook formats we rely on (verify against current docs in week 1). |
| `docs/04-DESIGN.md` | Terminal output style + the HTML report design. |
| `docs/05-LOG-AND-TRASH.md` | Hash chain, locking, masking, trash and retention — unit-tested. |
| `docs/06-BRAKES-FROM-SEATBELT.md` | How Black Box uses Seatbelt's engine (rules, shell parsing, masking, agent adapters). |
| `docs/07-CONTENT-GUIDE.md` | Wording (honest about limits). |
| `content/blackbox-defaults.json` | Trash, locking and truncation settings. (Brake rules and secret patterns live in `../peritumai-agent-seatbelt/content/`.) |
| `design/preview.html` | Mock of the terminal output and the HTML incident report. |
| `prompts/01…05-*.md` | Build prompts, in order. |

## How to start in Cursor

**Start with `CURSOR-INSTRUCTIONS.md`**: it has the kickoff prompt to paste into Cursor, the phases (one chat per phase), the acceptance checks, the QA script and the release checklist. The steps below are the short version.
1. Open `peritumai-agent-blackbox` in Cursor.
2. **Build Seatbelt first** (`../peritumai-agent-seatbelt/`, prompts 01–03): Black Box imports its engine.
3. Run prompts 01 → 05: *"Read AGENTS.md and prompts/01-scaffold.md, then do the task. Stop when the acceptance checks pass."*
4. **Test it on a throwaway repo first**, never on real work, until prompt 04 passes.

## Development

Node.js 22 or newer. Claude Code 2.1.139 or later. Seatbelt has to be built first (`../peritumai-agent-seatbelt/dist/`).

```bash
npm install
npm test
npm run lint
npm run dev -- --help
```

`npm test` builds `dist/cli.js` and then runs Vitest. `content/blackbox-defaults.json` and the package version are imported with `with { type: 'json' }` and bundled into that file. `content/` is still published so the defaults can be read on their own. `@peritumai/seatbelt` is left external: it is the one runtime dependency (`file:../peritumai-agent-seatbelt` until a published version is pinned).

Tests run in `fs.mkdtemp` directories. Do not install Black Box or Seatbelt hooks into this repository.

## The month
- **Week 1:** Seatbelt prompts 01–03 (its own kit).
- **Week 2:** Black Box prompts 01–02 on top of Seatbelt; use both on your own work; try to break them.
- **Week 3:** Black Box prompts 03–05; npm `@peritumai/blackbox` + GitHub; README demo GIF ("agent deletes a folder, file restored from trash, incident report").
- **Week 4:** launch a few days after Seatbelt: Show HN, AI-coding communities, a write-up of real agent-deletion incidents.

## Decisions already made
- **Node.js + TypeScript CLI, one runtime dependency — our own `@peritumai/seatbelt`** — bundled to one file. Hook body: median under 80 ms on a 10,000-event log. Report the spawned-process median and p95 beside it; that process is mostly Node starting, and it is not promised under 80 ms. A hook call without a snapshot returns inside 1 s. A call that snapshots may take up to the snapshot budget (default 4 s, at most 7 s). Claude Code 2.1.139 or later.
- **Per-project storage** in `.blackbox/` (log, trash, config), git-ignored. Nothing leaves the machine.
- **Deny only what's catastrophic, trash the rest:** inside-project deletes and overwrites are allowed but snapshotted first; dangerous-but-sometimes-needed commands **ask**; catastrophic ones are **denied**.
- **Honest limits:** brakes catch common mistakes, not a determined attacker; the hash chain shows edits/deletions in the log, but someone who controls the machine can rewrite the whole chain (anchoring the head hash helps; signed timestamps are Pro).
- **Licence:** Apache-2.0.

## Decided 2026-12-01
- **Seatbelt is its own product** (`@peritumai/seatbelt`, own repo and landing page). Black Box reuses its engine and replaces its hooks when installed.
- **npm:** `@peritumai/blackbox`, CLI `blackbox` + alias `pai-blackbox` (needs the free npm org `peritumai` — see `../peritumai-agent-seatbelt/docs/07-NPM-AND-RELEASE.md`).
- **More agents, incl. open source:** roadmap in `../peritumai-agent-seatbelt/docs/05-AGENTS-ROADMAP.md`; each new Seatbelt adapter also gives Black Box that agent.

## Still open
Decided 2026-12-01: production deploys **ask**, force push to main **blocked**, Seatbelt shared with Black Box. Nothing open for this kit.
