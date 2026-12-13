# PeritumAI apps — shared design system

> Source of truth: `DSPeritum/peritumai-shared/design/`. Every app kit has a copy in its own `design/` folder. Each app's `docs/04-DESIGN-SYSTEM.md` lists only its own extra components.

Same family as peritumai.com and PeritumAI Protect: deep navy, a **cyan → violet** brand gradient, calm and serious, no gimmicks. Business users print reports, so apps are **light by default when the OS is light**, dark when the OS is dark, user can override. Printed pages are always light.

Tokens live in `design/tokens.css` — copy into `src/styles/tokens.css` (web apps) and map them in Tailwind v4 `@theme`. CLI tools use the same palette for their HTML reports.

## Colors

### Brand (fixed, both themes)
| Token | Hex | Use |
|---|---|---|
| `--brand-cyan` | `#22D3EE` | Gradient start, accents on dark |
| `--brand-violet` | `#A78BFA` | Gradient end, accents on dark |
| `--brand-gradient` | `linear-gradient(90deg,#22D3EE,#A78BFA)` | Primary CTA background, logo, progress bar, thin top rule |
| `--brand-ink` | `#030712` | Text on gradient (contrast ≥ 7:1 on both ends) |
| `--brand-navy` | `#0B1236` | Headings on light, panels on dark |

### Light theme
| Token | Hex | Notes |
|---|---|---|
| `--bg` | `#F6F7FB` | Page background |
| `--surface` | `#FFFFFF` | Cards |
| `--surface-2` | `#F0F2F8` | Inset areas, table stripes, "Say this" box |
| `--border` | `#DCE1EC` | Hairlines |
| `--text` | `#0B1236` | Body text (≈ 17:1 on white) |
| `--text-muted` | `#4A5678` | Secondary text (≈ 7:1 on white) |
| `--accent` | `#0E7490` | Links, focus, selected (cyan-700; ≥ 5:1 on white) |
| `--accent-2` | `#6D28D9` | Secondary accent (violet-700) |
| `--focus` | `#0E7490` | Focus ring |

### Dark theme
| Token | Hex | Notes |
|---|---|---|
| `--bg` | `#030712` | Page background (site "ink") |
| `--surface` | `#0B1236` | Cards (site "panel") |
| `--surface-2` | `#111A44` | Inset areas |
| `--border` | `#1E2A55` | Hairlines (site "line") |
| `--text` | `#E6F1FF` | Body text |
| `--text-muted` | `#9FB3D1` | Secondary text |
| `--accent` | `#22D3EE` | Links, focus, selected |
| `--accent-2` | `#A78BFA` | Secondary accent |
| `--focus` | `#67E8F9` | Focus ring |

### Status colors (never color alone — always icon + word)
Token names come from the Stress Test (pass/partial/fail/na); other apps use the aliases `--ok-*`, `--warn-*`, `--bad-*`, `--neutral-*` (same values).

| Result | Light fg / bg | Dark fg / bg | Icon (lucide) |
|---|---|---|---|
| Pass | `#166534` / `#DCFCE7` | `#4ADE80` / `rgba(74,222,128,.12)` | `CircleCheck` |
| Partial | `#92400E` / `#FEF3C7` | `#FBBF24` / `rgba(251,191,36,.12)` | `CircleDot` (half) |
| Fail | `#991B1B` / `#FEE2E2` | `#F87171` / `rgba(248,113,113,.12)` | `CircleX` |
| N/A | `#475569` / `#F1F5F9` | `#94A3B8` / `rgba(148,163,184,.12)` | `CircleMinus` |
| Not tested | `--text-muted` / transparent, dashed border | same | `Circle` |

### Grades
| Grade | Color (both themes, used as fill with white/ink text checked) |
|---|---|
| A | `#16A34A` |
| B | `#65A30D` |
| C | `#CA8A04` (ink text) |
| D | `#EA580C` |
| E | `#DC2626` |

### Severity chips
critical = Fail colors + bold "Critical"; high = `#C2410C` on `#FFEDD5` (dark: `#FB923C`); medium = accent-2 tint; low = muted outline.

## Typography
Same stacks as the website (no web-font download → fast, private):
- **Sans (body/UI):** `"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`
- **Display (headings, grade letter):** `Bahnschrift, "Segoe UI", system-ui, -apple-system, sans-serif`
- **Mono (IDs, scripts):** `ui-monospace, Consolas, "SF Mono", Menlo, monospace`

| Role | Size / line-height / weight |
|---|---|
| Display (hero) | 40/48 · 600 · display (mobile 30/38) |
| H1 | 30/38 · 600 · display |
| H2 | 22/30 · 600 · display |
| H3 | 18/26 · 600 · sans |
| Body | 16/26 · 400 |
| Small | 14/22 · 400 |
| Caption/chip | 12/16 · 600 · letter-spacing .02em |
| Script ("Say this") | 17/28 · 400 · sans (not mono — must read like a customer message); test IDs in mono |
| Grade letter | 88/88 · 700 · display |

## Spacing, shape, depth
- 4 px grid: 4, 8, 12, 16, 24, 32, 48, 64.
- Radius: `--r-sm 6px` (chips, inputs), `--r-md 10px` (buttons, small cards), `--r-lg 16px` (cards, panels).
- Shadow (light only): `0 1px 2px rgba(11,18,54,.06), 0 4px 16px rgba(11,18,54,.06)`. Dark: no shadow, use border.
- Max content width 1120 px; runner card max 760 px.

## Shared components (every web app builds these with the same names)
- `Button` — variants: `primary` (brand gradient bg, ink text), `secondary` (surface bg, border, text), `ghost`, `danger` (fail colors). Sizes sm/md/lg. Min target 44×44 px.
- `Card`, `Panel` (surface + border + radius-lg).
- `Chip` / `ResultChip` / `SeverityChip` / `IdChip` (mono).
- `StatusChip` (icon + word), `ProgressBar` (brand gradient fill).
- App-specific components: see each app's `docs/04-DESIGN-SYSTEM.md`.
- `Toast`, `Dialog` (no native alert/confirm), `Banner` (info/warn/error).
- `TopBar`, `Footer`, `ThemeToggle`.
- Icons: `lucide-react` (ISC license).

## Product header pattern (all apps)
3 px brand-gradient rule at the very top → top bar: shield logo + "Peritum**AI**" (AI in gradient text) + product short name in muted text → nav → theme toggle. Footer: "Free & open source · by PeritumAI · {app-specific disclaimer} · GitHub".

## Motion
- 150 ms ease-out for hover/press; 200 ms for card change in runner (fade/slide 8 px). Respect `prefers-reduced-motion` (no movement, instant).

## Accessibility (WCAG 2.2 AA)
- All text ≥ 4.5:1 (large ≥ 3:1). Tokens above were chosen for that; re-check any new color.
- Visible focus ring: 2 px `--focus`, 2 px offset, on every interactive element.
- Full keyboard use; radio groups with arrow keys; skip-to-content link.
- Labels on every input; errors announced (`aria-live="polite"`).
- Result never by color only (icon + text).
- Respect reduced motion; zoom to 200 % without loss.

## Print (reports, certificates, evidence packs)
- `@media print`: force light tokens, hide top bar/actions/CTA, A4 margins 16 mm, avoid breaking cards (`break-inside: avoid`), show URLs of links in footnotes, page footer with disclaimer + page number via CSS where supported.
