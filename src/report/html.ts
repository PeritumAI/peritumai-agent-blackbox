import type { BlackBoxEvent } from '../core/events.js';
import type { TrashItem } from '../core/trash-store.js';
import type { ChainResult } from '../core/verify.js';
import { statusOf } from '../commands/log.js';
import type { StatusName } from '../ui/term.js';
import { METHOD, reportFooter } from './copy.js';
import { escapeHtml } from './escape.js';
import { SHIELD_SVG } from './logo.js';
import { reportCss } from './styles.js';

const PAGE = 400;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CHIP: Record<StatusName, { mark: string; label: string }> = {
  recorded: { mark: '·', label: 'Recorded' },
  allowed: { mark: '●', label: 'Allowed' },
  snapshot: { mark: '◆', label: 'Snapshot' },
  asked: { mark: '◐', label: 'Asked' },
  blocked: { mark: '■', label: 'Blocked' },
  error: { mark: '!', label: 'Error' },
  recovered: { mark: '·', label: 'Recovered' },
  tamper: { mark: '⚠', label: 'Tamper' },
};

export interface ReportOptions {
  project: string;
  verifyResult: ChainResult;
  trashIndex: TrashItem[];
  generatedAt: Date;
  version: string;
}

const FILTER_SCRIPT = `<script>
document.querySelectorAll('[data-filter]').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var name = btn.getAttribute('data-filter');
    document.querySelectorAll('tbody tr').forEach(function (row) {
      row.hidden = name !== 'all' && row.getAttribute('data-status') !== name;
    });
  });
});
</script>`;

function esc(value: unknown): string {
  return escapeHtml(value === undefined || value === null ? '' : String(value));
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function clock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function longUtc(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function detail(event: BlackBoxEvent): string {
  const input = record(event.input);
  if (typeof input?.command === 'string') return input.command;
  if (typeof input?.file_path === 'string') return input.file_path;
  if (typeof input?.path === 'string') return input.path;
  if (event.prompt) return event.prompt;
  if (event.reason) return event.reason;
  if (event.output?.summary) return event.output.summary;
  return event.hookEvent ?? event.kind;
}

function chip(event: BlackBoxEvent): string {
  const status = statusOf(event);
  const look = event.kind === 'prompt' ? { mark: '●', label: 'Prompt' } : CHIP[status];
  const kind = event.kind === 'prompt' ? 'recorded' : status;
  return `<span class="chip ${kind}">${esc(look.mark)} ${esc(look.label)}</span>`;
}

function cell(text: string): string {
  if (text.length <= 180) return `<td class="mono">${esc(text)}</td>`;
  return `<td class="mono">${esc(text.slice(0, 180))}…<details><summary>Full text</summary><pre>${esc(text)}</pre></details></td>`;
}

function trashCell(event: BlackBoxEvent): string {
  const ids = event.snapshotIds ?? [];
  if (ids.length === 0) return '<td></td>';
  const lines = ids.map((id) => `${id}\nblackbox trash restore ${id}`);
  return `<td class="mono">${esc(lines.join('\n')).replaceAll('\n', '<br>')}</td>`;
}

function attention(events: BlackBoxEvent[]): string {
  const rows = events.filter((event) => {
    const status = statusOf(event);
    return status === 'blocked' || status === 'asked' || status === 'tamper';
  });
  if (rows.length === 0) return '';
  const items = rows.map((event) => `<div class="it">${chip(event)} ${esc(clock(event.ts))} · ${esc(event.tool ?? '—')} · <code>${esc(detail(event))}</code>${event.ruleId ? ` · ${esc(event.ruleId)}` : ''}${event.reason ? ` — ${esc(event.reason)}` : ''}</div>`);
  return `<div class="sec"><h2>Needs attention</h2><div class="att">${items.join('')}</div></div>`;
}

function timeline(events: BlackBoxEvent[]): string {
  const shown = events.length > PAGE ? events.slice(0, PAGE) : events;
  const rows = shown.map((event) => {
    const status = event.kind === 'prompt' ? 'recorded' : statusOf(event);
    const prompt = event.kind === 'prompt' ? ' class="prompt"' : '';
    return `<tr${prompt} data-status="${status}"><td>${esc(clock(event.ts))}</td><td>${chip(event)}</td><td>${esc(event.tool ?? '—')}</td>${cell(detail(event))}<td>${esc(event.ruleId ?? '')}</td>${trashCell(event)}</tr>`;
  });
  const omitted = events.length - shown.length;
  const note = omitted > 0
    ? `<p class="note">Timeline shows the first ${PAGE} of ${events.length} events, in arrival order. ${omitted} later events are in the log; run blackbox log for the full timeline.</p>`
    : '';
  const buttons = ['all', 'blocked', 'asked', 'snapshot', 'recorded', 'tamper', 'error', 'recovered']
    .map((name) => `<button type="button" data-filter="${name}">${esc(name)}</button>`)
    .join('');
  return `<div class="sec"><h2>Timeline</h2><div class="filters">${buttons}</div>${note}<div class="scroll"><table><thead><tr><th>Time</th><th>Status</th><th>Tool</th><th>Detail</th><th>Rule</th><th>Trash</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
}

interface FileRow {
  path: string;
  written: number;
  edited: number;
  deleted: number;
  ids: string[];
}

function filesChanged(events: BlackBoxEvent[], trash: TrashItem[]): string {
  const byId = new Map(trash.map((item) => [item.id, item.originalPath]));
  const rows = new Map<string, FileRow>();
  for (const event of events) {
    const input = record(event.input);
    const id = event.snapshotIds?.[0];
    const path = (typeof input?.path === 'string' && input.path)
      || (typeof input?.file_path === 'string' && input.file_path)
      || (id ? byId.get(id) : undefined)
      || '';
    if (!path) continue;
    const row = rows.get(path) ?? { path, written: 0, edited: 0, deleted: 0, ids: [] };
    const tool = (event.tool ?? '').toLowerCase();
    if (tool === 'write') row.written += 1;
    else if (tool.includes('edit')) row.edited += 1;
    else if (event.kind === 'snapshot' || tool === 'bash') row.deleted += 1;
    for (const snap of event.snapshotIds ?? []) if (!row.ids.includes(snap)) row.ids.push(snap);
    rows.set(path, row);
  }
  if (rows.size === 0) return '<div class="sec"><h2>Files changed</h2><p class="note">No snapshotted paths in this range.</p></div>';
  const items = [...rows.values()].map((row) => {
    const counts = [
      row.written ? `written ${row.written}` : '',
      row.edited ? `edited ${row.edited}` : '',
      row.deleted ? `deleted ${row.deleted}` : '',
    ].filter((part) => part.length > 0);
    const restores = row.ids.map((id) => `blackbox trash restore ${id}`);
    return `<li><span class="mono">${esc(row.path)}</span> — ${esc(counts.join(', ') || 'changed')}${restores.length ? `<br><span class="mono">${esc(restores.join(' · '))}</span>` : ''}</li>`;
  });
  return `<div class="sec"><h2>Files changed</h2><ul>${items.join('')}</ul></div>`;
}

function tiles(events: BlackBoxEvent[], verify: ChainResult, fileCount: number): string {
  const count = (status: StatusName) => events.filter((event) => statusOf(event) === status).length;
  const chain = verify.ok
    ? `<div class="tile ok"><b>✓</b><span>verified to #${esc(verify.seq)}</span></div><div class="tile"><b class="mono">${esc(verify.hash.slice(0, 16))}…</b><span>head hash</span></div>`
    : `<div class="tile bad"><b>✗</b><span>broken at #${esc(verify.seq)} (${esc(verify.problem)})</span></div>`;
  return `<div class="tiles">
    <div class="tile"><b>${esc(events.length)}</b><span>events</span></div>
    <div class="tile bad"><b>${esc(count('blocked'))}</b><span>blocked</span></div>
    <div class="tile warn"><b>${esc(count('asked'))}</b><span>asked</span></div>
    <div class="tile"><b>${esc(count('snapshot'))}</b><span>snapshots</span></div>
    <div class="tile"><b>${esc(fileCount)}</b><span>files changed</span></div>
    ${chain}
  </div>`;
}

function fileCount(events: BlackBoxEvent[], trash: TrashItem[]): number {
  const byId = new Map(trash.map((item) => [item.id, item.originalPath]));
  const paths = new Set<string>();
  for (const event of events) {
    const input = record(event.input);
    const id = event.snapshotIds?.[0];
    const path = (typeof input?.path === 'string' && input.path) || (typeof input?.file_path === 'string' && input.file_path) || (id ? byId.get(id) : undefined);
    if (path) paths.add(path);
  }
  return paths.size;
}

/** Self-contained HTML. Dynamic values are escaped. Readable with JavaScript disabled. */
export function renderReport(events: BlackBoxEvent[], options: ReportOptions): string {
  const first = events[0];
  const last = events.at(-1);
  const agent = first?.agent === 'cursor' ? 'Cursor' : 'Claude Code';
  const session = first?.sessionId || 'none';
  const start = first ? longUtc(new Date(first.ts)) : '—';
  const end = last ? clock(last.ts) : '—';
  const meta = `Project ${options.project} · ${agent} · session ${session} · ${start} → ${end} UTC · generated ${longUtc(options.generatedAt)} UTC`;
  const warnings = options.verifyResult.warnings.map((line) => `<p class="note">${esc(line)}</p>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PeritumAI Agent Black Box — Incident report</title>
<style>${reportCss()}</style>
</head>
<body>
<div class="rule"></div>
<div class="wrap"><div class="report">
<div class="rule"></div>
<div class="rhead">
  <div class="brand">${SHIELD_SVG} Peritum<em>AI</em> Agent Black Box</div>
  <h1>Incident report</h1>
  <div class="meta">${esc(meta)}</div>
</div>
${tiles(events, options.verifyResult, fileCount(events, options.trashIndex))}
${warnings}
${attention(events)}
${timeline(events)}
${filesChanged(events, options.trashIndex)}
<div class="sec"><h2>Method and limits</h2><div class="limits">${esc(METHOD)}</div></div>
<div class="foot">${esc(reportFooter(options.version))}</div>
</div></div>
${FILTER_SCRIPT}
</body>
</html>
`;
}
