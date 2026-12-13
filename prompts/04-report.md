# Task 04 — HTML incident report

Read `docs/04-DESIGN.md` §3, `docs/07-CONTENT-GUIDE.md`, and look at `design/preview.html` (report part).

## Do
1. `src/report/styles.ts`: CSS built from `design/tokens.css` values (inline; light default, dark via `prefers-color-scheme`, print forced light, `print-color-adjust: exact` on chips).
2. `src/report/html.ts`: `renderReport(events, { project, verifyResult, trashIndex, generatedAt, version }) → string`. Sections per design doc: header (inline shield SVG), summary tiles, attention box, timeline table (`<details>` for long input), files changed (with restore commands), method & limits (exact text), footer (exact text). `escapeHtml` on **every** dynamic value. No external resources. Optional ≤ 2 KB inline JS for filter buttons (report must be fully readable without JS).
3. `blackbox report [--session id | --since 2h | --all] [--out file] [--open]`: default = latest session; writes to `.blackbox/reports/`; `--open` opens in the default browser (`start`/`open`/`xdg-open`).
4. Tests: `escapeHtml` cases; snapshot of a fixture session (blocked + asked + snapshot + tamper warning + masked secret); size check (< 2 MB for 5,000 events; paginate timeline beyond that with a note).

## Acceptance checks
- [ ] Report of the manual test session from prompt 03 opens offline, looks like the preview, prints to a clean A4 PDF (light).
- [ ] A command containing `<script>alert(1)</script>` shows as text.
- [ ] Masked secrets show as `⟦SECRET:…⟧`, never the value.
- [ ] Chain status shown correctly for a valid and a tampered log.
- [ ] lint/test/build pass; committed.
