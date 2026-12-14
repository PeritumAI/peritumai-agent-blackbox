# Log, hash chain, locking, masking, trash

## 1. Canonical JSON and hashing
- `canonicalJson(x)`: keys sorted recursively, no whitespace, UTF-8, numbers as JS `JSON.stringify` prints them, `undefined` fields omitted.
- `hash = sha256_hex(prevHash + canonicalJson(eventWithoutHash))`. Genesis `prevHash` = 64 × `0`.
- `seq` starts at 1 and increases by 1 per event across all daily files, in arrival order. Do not sort the chain by `ts`.

## 2. Append
A hook call that does not snapshot returns inside 1 s. A call that snapshots may take up to the snapshot budget in §5 (default 4 s, at most 7 s).

1. Acquire lock (`fs.openSync('.blackbox/lock', 'wx')`, write pid + ts). Retry with 10–50 ms jittered backoff up to 2 s. Lock older than 10 s → considered stale → remove and retry (log `blackbox_error` "stale lock broken"). If the pid in the lock file is not running (`process.kill(pid, 0)` throws `ESRCH`), remove the lock at once. The age rule stays for a pid that is still running, and for a lock file that has no pid yet.
2. A trailing partial line with no newline, when HEAD still names the complete line before it, was never committed. On the next append, move those bytes to `.blackbox/log/torn/<file>-<seq>.txt` and log `blackbox_error` "torn line moved …". `verify` reports that as a warning, not `unparseable`. If HEAD names the torn line itself, `verify` reports `unparseable` and the line stays.
3. Read `HEAD` (seq, hash, file). If missing but log files exist → rebuild from the last file's last line and log `blackbox_error` "HEAD rebuilt". If HEAD is present but the last line of HEAD's file has a higher seq, continue from that line and log the same "HEAD rebuilt" event.
4. Drain `pending/` events (that queue only, sorted by ts) first, then the current event: assign seq, prevHash, hash; append line + `\n` to today's file (UTC date) with `fs.appendFileSync`; `fsync` the file. Do not reorder the chain by `ts`.
5. Write HEAD atomically (write temp + rename).
6. Release lock (unlink).
- If the lock can't be acquired in 2 s → write event JSON (without seq/hash) to `pending/<ts>-<pid>.json` and return.

## 3. Verify
- Iterate all files in date order; parse each line; check `seq` continuity, `prevHash` == previous `hash`, recomputed hash == stored `hash`.
- Report first failure: `{ ok: false, seq, file, line, problem: 'edited' | 'missing' | 'reordered' | 'unparseable' }`. Exit 1.
- A cut-off tail (HEAD's seq is past the last line) prints `missing seq 13–15 (after line 12)`: the first missing seq through HEAD's seq, and the last line still in the log. It does not print `line 0`.
- Also report `pending/` leftovers (not an error, a warning). A recoverable torn line is a warning (`torn line in <file> after seq N`), not `unparseable`.
- `stale lock broken`, `HEAD rebuilt` and a moved torn line are recoveries. `log` and the report show them as `· RECOVERED`, not `ERROR`. Other `blackbox_error` events stay `ERROR`.

## 4. Masking (before hashing and writing)
- Before `maskDeep`, cut every string to its field limit plus 4,096 characters (longer than any secret). Then mask once, then truncate to `maxInputChars` or `maxOutputChars`. A secret split by that first cut is not stored, not even in part.
- Call Seatbelt's `maskDeep` once. It already compiles the Protect patterns (including a leading `(?i)`), plus bearer, DB-password and env-assignment masks, and returns `{ value, firedRuleIds }`. A second pass would double-mask.
- Apply it to every string in `input`, `output.summary`, `prompt` and `reason`. Replacement: `⟦SECRET:<placeholder>⟧` (placeholder from the rule, e.g. `AWS_KEY`).
- `masked` lists the rule ids that fired (not the values).
- File **contents** saved to trash are **not masked** (they must restore exactly) — trash is local-only and permission-restricted; the report never shows trash contents, only paths.
- Masking is best-effort; the report footer says so.

## 5. Trash
- **Kinds:** `file` (copy of a file before delete/overwrite), `dir-manifest` (list of files + blobs for a directory delete), `git-patch` (`git diff HEAD --binary` + list of untracked files with blobs, before `reset --hard`, `clean -fd`, `checkout -- .`, `restore .`, `stash drop`, `branch -D`), `reverse-edit` (an edit that had no `preToolUse`; the reverse patch from `afterFileEdit`).
- **When:** `decide` with `blackBox: true` returns `snapshotTargets` (`path` or `git-patch`). Map a `path` to `file` or `dir-manifest` with `stat`. Build the git patch here. `reverse-edit` is only an edit that had no `preToolUse`. A deny has no targets. If a snapshot fails, apply `onSnapshotFail` (`ask` when the field is omitted; `SB-WRITE-SNAPSHOT` sets `none`).
- **Limits:** skip single files > 50 MB (record `skipped: too-large`), directory deletes > 20,000 files or > 500 MB → don't snapshot, then apply `onSnapshotFail`. All snapshots in one hook call share `snapshotBudgetMs` (default 4 s from hook start, capped at 7 s). When the budget runs out, stop, write no trash index entry for the unfinished item, log `skipped: time-budget`, and apply `onSnapshotFail`. Blobs that no index entry names are deleted at the next purge.
- **Dedupe** blobs by sha256. `index.jsonl` (append-only, not hash-chained, but each snapshot is also recorded as a `snapshot` event in the chain with the trash id and sha256).
- **Restore:** `trash restore <id>` writes files back to original paths (refuses to overwrite existing files unless `--force`; `--to <dir>` to restore elsewhere) and logs a `restore` event. An untracked file from a `git-patch` item that is still on disk with the same sha256 is not a conflict; it is skipped. A different content refuses unless `--force`.
- **Purge:** older than 7 days or over size cap, oldest first; logs one summary event per purge run.

## 6. Required tests
See `.cursor/rules/30-testing.mdc` (chain, lock, mask, trash). Also: Windows paths with spaces and backslashes; Unicode filenames; symlinks (snapshot the link, not the target; never follow symlinks outside the project).
