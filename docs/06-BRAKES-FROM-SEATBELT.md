# Brakes come from PeritumAI Agent Seatbelt

Decided 2026-12-01: the brakes are their own product, **PeritumAI Agent Seatbelt** (`../peritumai-agent-seatbelt/`, npm `@peritumai/seatbelt`). Black Box imports it as a library, so both always block the same things and a fix in one helps both.

## What Black Box uses from Seatbelt
| Seatbelt export | Black Box uses it for |
|---|---|
| `agents.claude`, `agents.cursor` (+ every later adapter) | Parse every hook event from stdin; format deny/ask responses |
| `loadRules`, `decide` | The decision for each pre-action event (`deny` / `ask` / `snapshot` / `none`) and `snapshotTargets` |
| `parseShell` | Showing parsed commands in `blackbox log` and the report |
| `maskDeep` | Masking secrets before hashing and writing |

Rules, IDs (`SB-…`), the 53-row test table and the agent roadmap are documented in Seatbelt's `docs/04-RULES-ENGINE.md` and `docs/05-AGENTS-ROADMAP.md`.

## What Black Box adds
- **Snapshot step:** when `decide` returns `snapshotTargets`, copy them to the trash first (`05-LOG-AND-TRASH.md` §5), then let the action run. Seatbelt alone skips this.
- **Recording** of every event (not only pre-action), hash chain, report, verify, anchor.
- **Hooks for all events** — `blackbox init` replaces Seatbelt's pre-action-only entries if present (one hook call does both).

## Versioning
Black Box pins an exact Seatbelt version. When Seatbelt adds rules or agents, bump the dependency in Black Box and release both.
