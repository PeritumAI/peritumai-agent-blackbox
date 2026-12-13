# Task 02 — Event store, hash chain, locking, masking, verify, log, anchor

Read `docs/02-ARCHITECTURE.md` §2–§3 and `docs/05-LOG-AND-TRASH.md` §1–§4.

## Do
1. `src/core/events.ts`: `BlackBoxEvent` type (include `hookEvent`, the agent's own event name), `canonicalJson`, `truncateDeep(input, maxChars)`. `seq` is arrival order. Do not sort the chain by `ts`. Store normalised fields, not `raw`.
2. `src/core/chain.ts`: `appendEvents(events, store)` (assign seq/prevHash/hash, daily UTC files, HEAD atomic write, fsync), `verifyChain(dir) → result`, `readEvents({ since, sessionId, kinds })` streaming line by line.
3. `src/core/lock.ts`: `withLock(fn, { waitMs, staleMs })`; on timeout → write to `pending/`; `drainPending()` inside the next lock.
4. Masking: call Seatbelt's `maskDeep` before hashing and writing (no own mask code). Grep test: no sample secret in any written file.
5. Commands: `blackbox verify` (exit 1 on failure, print first problem), `blackbox log` (filters, terminal timeline per design doc, `--json`), `blackbox anchor` (prints `seq`, `hash`, UTC time, and a one-line "paste this into a commit message or ticket" string).
6. File permissions: create dirs 0700, files 0600 on POSIX; on Windows skip silently.
7. Tests per `.cursor/rules/30-testing.mdc` (chain, lock with 20 parallel child processes, mask, cross-day boundary using an injected clock).

## Acceptance checks
- [ ] Editing any field of a middle event → `verify` names that seq; deleting a line → "missing"; swapping lines → "reordered".
- [ ] 20 parallel appends → seq 1..20 continuous, no interleaved bytes.
- [ ] No Protect sample secret appears in any written file (grep test).
- [ ] Performance: appending to a 10,000-event log < 80 ms median in process (report the number). Also report the spawned-process median and p95. Do not promise that process is under 80 ms.
- [ ] lint/test/build pass; committed.
