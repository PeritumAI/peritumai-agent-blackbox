# Brakes come from PeritumAI Agent Seatbelt

Decided 2026-12-01: the brakes are their own product, **PeritumAI Agent Seatbelt** (`../peritumai-agent-seatbelt/`, npm `@peritumai/seatbelt`). Black Box imports it as a library. The API below is Seatbelt 1.0.0 (checked 2026-12-13).

## What Black Box uses from Seatbelt
| Seatbelt export | Black Box uses it for |
|---|---|
| `agents.claude`, `agents.cursor` | `parse(stdin, env)` returns an event or `null`. `respond(decision, event)` prints a deny or an ask. Claude uses the event name for `PreToolUse` and `PreSkillShellCommand`. Cursor needs the event to pick the response shape. |
| `loadRules`, `decide` | `decision` is `allow` / `ask` / `deny` / `none`. Pass `blackBox: true` or snapshot rules leave `snapshotTargets` empty. There is no decision value `snapshot`. |
| `parseShell` | Parsed commands in `blackbox log` and the report |
| `maskDeep` | Mask before hashing. Returns `{ value, firedRuleIds }`. Do not mask again. |
| `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest` | `blackbox rules list` and `rules test` print Seatbelt's own text |
| `findProjectRoot`, `currentBranch` | Project root and branch. Do not start a git process. |
| `isSeatbeltHook`, `isBlackBoxHook`, `claudeHookEntry`, `cursorHookCommand` | `init` finds Seatbelt's entries and writes ours. Black Box sets `"async": true` itself. |

Rules, IDs (`SB-…`) and the test table (rows 1–67, 29 rule ids) are documented in Seatbelt's `docs/04-RULES-ENGINE.md`. The agent roadmap is Seatbelt's `docs/05-AGENTS-ROADMAP.md`.

## What Black Box adds
- **Snapshot step:** when `snapshotTargets` is non-empty, copy those paths to the trash, then respond. Seatbelt alone skips the copy. Allow and `none` print nothing. The restore id is in the log, `blackbox log` and the report, not in the agent response.
- **Recording** of every installed event, the hash chain, the report, verify and anchor. Do not store `raw`.
- **Hooks for all events** — `blackbox init` replaces Seatbelt's pre-action entries (one hook call does both). The settings merge is Black Box's own code.
