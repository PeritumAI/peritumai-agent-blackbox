# Publish

Black Box is on npm as `@peritumai/blackbox`. It pins `@peritumai/seatbelt` to one exact published version. The coding agent never pushes, tags or publishes.

## A new release
1. If Seatbelt changed, publish Seatbelt first. Then pin its exact version in `package.json`, and update `tests/unit/package.test.ts` to match.
2. Bump the version with `npm version <x.y.z> --no-git-tag-version`. Update the version tests and add a `CHANGELOG.md` entry.
3. Run `npm run lint`, `npm test` and `npm pack --dry-run`, then commit.
4. Push `main` and wait for CI to pass on ubuntu, windows and macOS.
5. Tag `v<x.y.z>` and push the tag. `release.yml` creates the GitHub Release with the tarball and `SHA256SUMS`.
6. `npm publish --access public` from the owner's own terminal. npm asks for browser 2FA approval, so it cannot run from a background shell.
