# Release 1.0.2 — 2026-12-15

Docs-only patch. Left unpushed, untagged, and unpublished.

## Changes

- README Install section shows the commands. Removed “The package is not on npm yet. When it is:”.
- Re-read the rest of the README. The hidden GIF comment is unchanged. The Cursor sentence stays: it says live-session confirmation is still open, which is separate from the npm release.
- `package.json` and `package-lock.json` are `1.0.2`. `@peritumai/seatbelt` stays `1.0.1`.
- CHANGELOG: `## [1.0.2] - 2026-12-15` and `### Changed – README: install instructions now that the package is on npm.`
- Three `--version` expectations now say `1.0.2` (`tests/unit/cli.test.ts`, `tests/integration/cli.test.ts`). `src/` is unchanged. The first test run failed those three pins.

## Checks

- `npm run lint`: pass (`eslint` and `tsc --noEmit`)
- `npm test`: 24 files, 103 tests passed
- `npm run build`: pass (`dist/api.js` 24.91 KB, `dist/cli.js` 136.33 KB)
- `npm pack --dry-run`: `peritumai-blackbox-1.0.2.tgz`, 7 files, package 43.3 kB, unpacked 182.2 kB

Packed files:

- `LICENSE` (11.4 kB)
- `NOTICE` (103 B)
- `README.md` (4.1 kB)
- `content/blackbox-defaults.json` (467 B)
- `dist/api.js` (25.5 kB)
- `dist/cli.js` (139.6 kB)
- `package.json` (1.1 kB)

## Left unstaged

`docs/07-CONTENT-GUIDE.md` has a local addition (owner rule on public text, dated 2026-12-15). It was already modified in the working tree and is not in this commit.
