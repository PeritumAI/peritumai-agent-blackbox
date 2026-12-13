# Log, hash chain, locking, masking, trash

## 1. Canonical JSON and hashing
- `canonicalJson(x)`: keys sorted recursively, no whitespace, UTF-8, numbers as JS `JSON.stringify` prints them, `undefined` fields omitted.
- `hash = sha256_hex(prevHash + canonicalJson(eventWithoutHash))`. Genesis `prevHash` = 64 × `0`.
- `seq` starts at 1 and increases by 1 per event across all daily files.

## 2. Append
1. Acquire lock (`fs.openSync('.blackbox/lock', 'wx')`, write pid + ts). Retry with 10–50 ms jittered backoff up to 2 s. Lock older than 10 s → considered stale → remove and retry (log `blackbox_error` "stale lock broken").
2. Read `HEAD` (seq, hash, file). If missing but log files exist → rebuild HEAD by scanning the last file's last line (and log `blackbox_error` "HEAD rebuilt").
3. Drain `pending/` events (sorted by ts) first, then the current event: assign seq, prevHash, hash; append line + `\n` to today's file (UTC date) with `fs.appendFileSync`; `fsync` the file.
4. Write HEAD atomically (write temp + rename).
5. Release lock (unlink).
- If the lock can't be acquired in 2 s → write event JSON (without seq/hash) to `pending/<ts>-<pid>.json` and return.

## 3. Verify
- Iterate all files in date order; parse each line; check `seq` continuity, `prevHash` == previous `hash`, recomputed hash == stored `hash`.
- Report first failure: `{ ok: false, seq, file, line, problem: 'edited' | 'missing' | 'reordered' | 'unparseable' }`. Exit 1.
- Also report `pending/` leftovers (not an error, a warning).

## 4. Masking (before hashing and writing)
- Use Seatbelt's `maskDeep` (patterns: Seatbelt's `content/protect-secrets.json`, PeritumAI Protect builtin.secrets v1.0.0, 21 rules). .NET-style leading `(?i)` → strip it and add the `i` flag (4 rules need this). All compiled once with `u` flag; a pattern that fails to compile is skipped and logged once.
- Apply to every string field of `input`, `output.summary`, `prompt`, `reason` (deep walk). Replacement: `⟦SECRET:<placeholder>⟧` (placeholder from the rule, e.g. `AWS_KEY`).
- Extra built-in masks: `Authorization: Bearer …` headers, `--password=…`/`-p…` arguments in common DB CLIs, `.env`-style `KEY=value` lines when the key name contains `SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE`.
- `masked` field lists rule ids that fired (not the values).
- File **contents** saved to trash are **not masked** (they must restore exactly) — trash is local-only and permission-restricted; the report never shows trash contents, only paths.
- Masking is best-effort; the report footer says so.

## 5. Trash
- **Kinds:** `file` (copy of a file before delete/overwrite), `dir-manifest` (list of files + blobs for a directory delete), `git-patch` (`git diff HEAD --binary` + list of untracked files with blobs, before `reset --hard`, `clean -fd`, `checkout -- .`, `restore .`, `stash drop`, `branch -D`), `reverse-edit` (Cursor after-edit reverse patch).
- **When:** rules with action `snapshot` (or `snapshot+ask`) before returning the decision. Targets come from the parsed command (rm/mv/cp-over/redirect `>`/truncate/`sed -i`) or from the tool input (`Write` to an existing file, `Edit`, `MultiEdit`).
- **Limits:** skip single files > 50 MB (record `skipped: too-large`), directory deletes > 20,000 files or > 500 MB → don't snapshot, apply rule's `onSnapshotFail` (default `ask`).
- **Dedupe** blobs by sha256. `index.jsonl` (append-only, not hash-chained, but each snapshot is also recorded as a `snapshot` event in the chain with the trash id and sha256).
- **Restore:** `trash restore <id>` writes files back to original paths (refuses to overwrite existing files unless `--force`; `--to <dir>` to restore elsewhere) and logs a `restore` event.
- **Purge:** older than 7 days or over size cap, oldest first; logs one summary event per purge run.

## 6. Required tests
See `.cursor/rules/30-testing.mdc` (chain, lock, mask, trash). Also: Windows paths with spaces and backslashes; Unicode filenames; symlinks (snapshot the link, not the target; never follow symlinks outside the project).
