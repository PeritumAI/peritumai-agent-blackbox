import path from 'node:path';
import type { ParsedArgs } from '../args.js';
import { now } from '../core/clock.js';
import type { BlackBoxEvent } from '../core/events.js';
import { projectRoot } from '../core/paths.js';
import { readEvents, verifyChain, type ReadQuery } from '../core/verify.js';
import type { Io } from '../io.js';
import { canonicalJson } from '../core/canonical.js';
import { formatTimelineRow, headerLine, shouldColor, supportsUnicode, type StatusName } from '../ui/term.js';

const ONLY = new Set(['blocked', 'asked', 'snapshot', 'error']);

export function parseSince(value: string, at: Date): Date | undefined {
  const rel = /^(\d+)(m|h|d)$/.exec(value.trim());
  if (rel?.[1] && rel[2]) {
    const count = Number(rel[1]);
    const unit = rel[2];
    const ms = unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
    return new Date(at.getTime() - count * ms);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function recovered(reason: string | undefined): boolean {
  if (!reason) return false;
  return reason === 'stale lock broken' || reason === 'HEAD rebuilt' || reason.startsWith('torn line moved');
}

export function statusOf(event: BlackBoxEvent): StatusName {
  if (event.kind === 'tamper_warning') return 'tamper';
  if (event.kind === 'blackbox_error' && recovered(event.reason)) return 'recovered';
  if (event.kind === 'blackbox_error') return 'error';
  if (event.decision === 'deny') return 'blocked';
  if (event.decision === 'ask') return 'asked';
  if (event.kind === 'snapshot' && notSaved(event)) return 'not-saved';
  if (event.kind === 'snapshot') return 'snapshot';
  if (event.decision === 'allow') return 'allowed';
  return 'recorded';
}

function notSaved(event: BlackBoxEvent): boolean {
  const input = record(event.input);
  if (input?.skipped === 'time-budget') return true;
  return input?.skipped === 'too-large' && input.failed === true;
}

/** Command, path, or prompt. A bare reason is shown as `{event} ({reason})`. */
export function detailOf(event: BlackBoxEvent): string {
  if (statusOf(event) === 'not-saved' && event.reason) return event.reason;
  const input = record(event.input);
  if (typeof input?.command === 'string') return input.command;
  if (typeof input?.file_path === 'string') return input.file_path;
  if (typeof input?.path === 'string') return input.path;
  if (event.prompt) return event.prompt;
  if (event.reason) {
    const name = event.hookEvent && event.hookEvent.length > 0 ? event.hookEvent : event.kind;
    return `${name} (${event.reason})`;
  }
  if (event.output?.summary) return event.output.summary;
  return event.hookEvent ?? event.kind;
}

function clockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function parseOnly(value: string): string[] | undefined {
  const parts = value.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  if (parts.length === 0 || parts.some((part) => !ONLY.has(part))) return undefined;
  return parts;
}

/** Timeline in seq order. Non-TTY is tab-separated. `--json` is one JSON object per line. */
export function runLog(parsed: ParsedArgs, io: Io): number {
  const sinceText = parsed.flags.since;
  const since = typeof sinceText === 'string' ? parseSince(sinceText, now()) : undefined;
  if (typeof sinceText === 'string' && !since) {
    io.stderr.write('Black Box: --since expects 30m, 2h, 1d, or an ISO time.\n');
    return 1;
  }
  const onlyText = parsed.flags.only;
  const only = typeof onlyText === 'string' ? parseOnly(onlyText) : undefined;
  if (typeof onlyText === 'string' && !only) {
    io.stderr.write('Black Box: --only expects blocked, asked, snapshot, or error.\n');
    return 1;
  }
  const root = projectRoot(io.cwd);
  const query: ReadQuery = {
    ...(since ? { since } : {}),
    ...(typeof parsed.flags.session === 'string' ? { sessionId: parsed.flags.session } : {}),
  };
  let events = readEvents(root, query);
  if (only) events = events.filter((event) => only.includes(statusOf(event)));
  if (parsed.flags.json === true) {
    for (const event of events) io.stdout.write(`${canonicalJson(event)}\n`);
    return 0;
  }
  const chain = verifyChain(root);
  const plain = !io.isTTY;
  const look = {
    color: plain ? false : shouldColor({ isTTY: io.isTTY, env: io.env }),
    unicode: plain ? false : supportsUnicode(io.env),
  };
  io.stdout.write(`${headerLine(path.basename(root), events.length, chain.ok, look)}\n`);
  for (const event of events) {
    io.stdout.write(
      `${formatTimelineRow(
        { time: clockTime(event.ts), status: statusOf(event), tool: event.tool ?? '', detail: detailOf(event), rule: event.ruleId },
        { ...look, columns: io.columns, plain },
      )}\n`,
    );
  }
  return 0;
}
