# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.2] - 2026-12-15

### Changed – README: install instructions now that the package is on npm.

## [1.0.1] - 2026-12-15

### Fixed

- Uses Seatbelt 1.0.1: on macOS, and for any project reached through a symlink, deletes inside the project were blocked as if they were outside it.

## [1.0.0] - 2026-12-14

First release.

### Added

- Hash-chained local log, Seatbelt brakes, 7-day trash, and an HTML incident report.
- Claude Code hooks via `blackbox init --claude`.
- Cursor Agents Window hooks via `blackbox init --cursor` (experimental), including `reverse-edit` for an edit that had no `preToolUse`. Tested with recorded Cursor events, not yet in a live Cursor session.

### Fixed

- A file too large to copy is not saved. Every failed snapshot is labelled NOT SAVED, and the agent is asked first.
