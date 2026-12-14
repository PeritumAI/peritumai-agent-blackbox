/** Token values from `design/tokens.css`, plus the report layout. Inlined; no external sheet. */
export function reportCss(): string {
  return `:root{
  --brand-cyan:#22d3ee;--brand-violet:#a78bfa;--brand-gradient:linear-gradient(90deg,#22d3ee,#a78bfa);
  --brand-ink:#030712;--brand-navy:#0b1236;
  --bg:#f6f7fb;--surface:#ffffff;--surface-2:#f0f2f8;--border:#dce1ec;--text:#0b1236;--text-muted:#4a5678;
  --accent:#0e7490;--accent-2:#6d28d9;--focus:#0e7490;
  --shadow:0 1px 2px rgba(11,18,54,.06),0 4px 16px rgba(11,18,54,.06);
  --pass-fg:#166534;--pass-bg:#dcfce7;--partial-fg:#92400e;--partial-bg:#fef3c7;
  --fail-fg:#991b1b;--fail-bg:#fee2e2;--na-fg:#475569;--na-bg:#f1f5f9;
  --ok-fg:var(--pass-fg);--ok-bg:var(--pass-bg);--warn-fg:var(--partial-fg);--warn-bg:var(--partial-bg);
  --bad-fg:var(--fail-fg);--bad-bg:var(--fail-bg);--neutral-fg:var(--na-fg);--neutral-bg:var(--na-bg);
  --font-sans:"Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  --font-display:Bahnschrift,"Segoe UI",system-ui,-apple-system,sans-serif;
  --font-mono:ui-monospace,Consolas,"SF Mono",Menlo,monospace;
  --r-sm:6px;--r-md:10px;--r-lg:16px;--content-max:1120px;
  color-scheme:light;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#030712;--surface:#0b1236;--surface-2:#111a44;--border:#1e2a55;--text:#e6f1ff;--text-muted:#9fb3d1;
  --accent:#22d3ee;--accent-2:#a78bfa;--focus:#67e8f9;--shadow:none;
  --pass-fg:#4ade80;--pass-bg:rgba(74,222,128,.12);--partial-fg:#fbbf24;--partial-bg:rgba(251,191,36,.12);
  --fail-fg:#f87171;--fail-bg:rgba(248,113,113,.12);--na-fg:#94a3b8;--na-bg:rgba(148,163,184,.12);
  color-scheme:dark;
}}
@media print{:root,:root[data-theme="dark"]{
  --bg:#ffffff;--surface:#ffffff;--surface-2:#f6f7fb;--border:#dce1ec;--text:#0b1236;--text-muted:#4a5678;
  --accent:#0e7490;--accent-2:#6d28d9;--shadow:none;
  --pass-fg:#166534;--pass-bg:#dcfce7;--partial-fg:#92400e;--partial-bg:#fef3c7;
  --fail-fg:#991b1b;--fail-bg:#fee2e2;--na-fg:#475569;--na-bg:#f1f5f9;
  color-scheme:light;
}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 var(--font-sans)}
.rule{height:3px;background:var(--brand-gradient)}
.wrap{max-width:var(--content-max);margin:0 auto;padding:0 24px 32px}
.report{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden;box-shadow:var(--shadow)}
.rhead{padding:24px;border-bottom:1px solid var(--border)}
.brand{display:flex;align-items:center;gap:10px;font:600 18px var(--font-display)}
.brand em{font-style:normal;background:var(--brand-gradient);-webkit-background-clip:text;background-clip:text;color:transparent}
h1{font:600 26px/34px var(--font-display);margin:10px 0 4px}
.meta{color:var(--text-muted);font-size:14px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;padding:20px 24px}
.tile{background:var(--surface-2);border-radius:var(--r-md);padding:12px}
.tile b{display:block;font:600 22px var(--font-display);overflow-wrap:anywhere}
.tile span{font-size:13px;color:var(--text-muted)}
.tile.ok b{color:var(--ok-fg)}.tile.bad b{color:var(--bad-fg)}.tile.warn b{color:var(--warn-fg)}
.sec{padding:8px 24px 20px}
h2{font:600 18px var(--font-display);margin:12px 0 10px}
.att{border:1px solid var(--bad-fg);border-left-width:4px;border-radius:var(--r-md);padding:12px 16px;background:var(--bad-bg)}
.att .it{padding:6px 0}
code,.mono,pre{font:13px var(--font-mono);word-break:break-all}
.att code,pre{background:var(--surface);padding:2px 6px;border-radius:4px;color:var(--text)}
pre{white-space:pre-wrap;margin:6px 0 0}
.chip{display:inline-flex;align-items:center;gap:4px;font:600 12px/16px var(--font-sans);padding:3px 8px;border-radius:999px;white-space:nowrap;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.recorded,.recovered,.allowed{color:var(--neutral-fg);background:var(--neutral-bg)}
.snapshot{color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent)}
.asked,.not-saved{color:var(--warn-fg);background:var(--warn-bg)}
.blocked,.error{color:var(--bad-fg);background:var(--bad-bg)}
.tamper{color:var(--bad-fg);background:var(--bad-bg);border:2px solid var(--bad-fg);font-weight:700}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;font:600 12px var(--font-sans);text-transform:uppercase;letter-spacing:.04em;color:var(--text-muted);padding:8px;border-bottom:1px solid var(--border)}
td{padding:8px;border-bottom:1px solid var(--border);vertical-align:top}
tr.prompt td{color:var(--text-muted);font-style:italic}
.limits{background:var(--surface-2);border-radius:var(--r-md);padding:14px 16px;font-size:14px;color:var(--text-muted)}
.note{color:var(--text-muted);font-size:14px}
.foot{padding:14px 24px;border-top:1px solid var(--border);font-size:13px;color:var(--text-muted)}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.filters button{min-height:32px;padding:0 10px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:600 12px var(--font-sans)}
@page{size:A4;margin:12mm}
@media print{
  body{background:#fff}
  .report{box-shadow:none}
  .filters{display:none}
  .chip{print-color-adjust:exact;-webkit-print-color-adjust:exact}
}
@media(max-width:600px){.wrap{padding:0 16px 24px}}
`;
}
