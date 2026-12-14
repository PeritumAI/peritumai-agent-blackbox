import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { eventHash, readHead } from './chain.js';
import type { BlackBoxEvent, Head, Kind } from './events.js';
import { GENESIS } from './events.js';
import { errorCode, logFiles } from './files.js';
import { pendingDir } from './paths.js';
import { findTorn } from './torn.js';

export type ChainProblem = 'edited' | 'missing' | 'reordered' | 'unparseable';

export interface ChainFailure {
  ok: false;
  seq: number;
  file: string;
  line: number;
  problem: ChainProblem;
  warnings: string[];
  /** A cut-off tail: missing seqs `from` through `to`, after the last line still in the log. */
  tail?: { from: number; to: number; afterLine?: number };
}

export interface ChainSuccess {
  ok: true;
  seq: number;
  hash: string;
  warnings: string[];
}

export type ChainResult = ChainFailure | ChainSuccess;

export interface ReadQuery {
  since?: Date;
  sessionId?: string;
  kinds?: Kind[];
}

interface Row {
  file: string;
  line: number;
  event?: BlackBoxEvent;
}

const HEAD_MISSING = 'HEAD is missing. Rebuilding it after a crash is normal.';

function asEvent(value: unknown): BlackBoxEvent | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const event = value as Partial<BlackBoxEvent>;
  if (event.v !== 1 || typeof event.seq !== 'number' || typeof event.hash !== 'string') return undefined;
  if (typeof event.prevHash !== 'string' || typeof event.ts !== 'string' || typeof event.kind !== 'string') return undefined;
  return value as BlackBoxEvent;
}

function rowsIn(file: string, dropTail: boolean): Row[] {
  const text = readFileSync(file, 'utf8');
  const rows: Row[] = [];
  const lines = text.split('\n');
  const end = dropTail && text.length > 0 && !text.endsWith('\n') ? lines.length - 1 : lines.length;
  for (let i = 0; i < end; i += 1) {
    const raw = lines[i] ?? '';
    const line = raw.replace(/\r$/, '');
    if (line.length === 0) continue;
    try {
      const event = asEvent(JSON.parse(line) as unknown);
      rows.push(event ? { file: path.basename(file), line: i + 1, event } : { file: path.basename(file), line: i + 1 });
    } catch {
      rows.push({ file: path.basename(file), line: i + 1 });
    }
  }
  return rows;
}

function pendingCount(root: string): number {
  try {
    return readdirSync(pendingDir(root)).filter((name) => name.endsWith('.json')).length;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return 0;
    throw error;
  }
}

function warningsFor(root: string, files: string[], head: Head | undefined): string[] {
  const warnings: string[] = [];
  if (!head && files.length > 0) warnings.push(HEAD_MISSING);
  const waiting = pendingCount(root);
  if (waiting > 0) warnings.push(`${waiting} event(s) still in pending/.`);
  return warnings;
}

function fail(problem: ChainProblem, seq: number, file: string, line: number, warnings: string[]): ChainFailure {
  return { ok: false, problem, seq, file, line, warnings };
}

function brokenLink(rows: Row[], index: number, warnings: string[]): ChainFailure | undefined {
  const row = rows[index];
  if (!row?.event) return fail('unparseable', index === 0 ? 1 : (rows[index - 1]?.event?.seq ?? 0) + 1, row?.file ?? '', row?.line ?? 0, warnings);
  const event = row.event;
  const previous = index === 0 ? undefined : rows[index - 1]?.event;
  const expected = previous ? previous.seq + 1 : 1;
  const prevHash = previous ? previous.hash : GENESIS;
  const { hash, ...body } = event;
  if (eventHash(body) !== hash) return fail('edited', event.seq, row.file, row.line, warnings);
  if (event.seq === expected && event.prevHash === prevHash) return undefined;
  if (event.seq < expected) return fail('reordered', event.seq, row.file, row.line, warnings);
  const inversion = rows.slice(index + 1).some((later) => later.event !== undefined && later.event.seq < event.seq);
  if (inversion || event.seq === expected) return fail('reordered', event.seq, row.file, row.line, warnings);
  return fail('missing', expected, row.file, row.line, warnings);
}

/** First problem in the chain. A cut-off tail names the missing seq range. A missing HEAD is a warning. */
export function verifyChain(root: string): ChainResult {
  const files = logFiles(root);
  const head = readHead(root);
  const warnings = warningsFor(root, files, head);
  const torn = findTorn(root, head);
  if (torn?.recoverable) warnings.push(`torn line in ${torn.file} after seq ${torn.lastSeq}`);
  const rows = files.flatMap((file) => rowsIn(file, torn?.recoverable === true && path.basename(file) === torn.file));
  for (let i = 0; i < rows.length; i += 1) {
    const problem = brokenLink(rows, i, warnings);
    if (problem) return problem;
  }
  const lastRow = rows.at(-1);
  const last = lastRow?.event;
  if (head && (!last || head.seq > last.seq)) {
    const from = (last?.seq ?? 0) + 1;
    return {
      ok: false,
      problem: 'missing',
      seq: head.seq,
      file: lastRow?.file ?? head.file,
      line: lastRow?.line ?? 0,
      warnings,
      tail: { from, to: head.seq, ...(lastRow && lastRow.line > 0 ? { afterLine: lastRow.line } : {}) },
    };
  }
  if (head && last && head.seq === last.seq && head.hash !== last.hash) {
    return fail('edited', head.seq, head.file, rows.at(-1)?.line ?? 0, warnings);
  }
  if (head && last && head.seq < last.seq) warnings.push('HEAD is behind the last event.');
  return { ok: true, seq: last?.seq ?? 0, hash: last?.hash ?? GENESIS, warnings };
}

function matches(event: BlackBoxEvent, query: ReadQuery): boolean {
  if (query.sessionId !== undefined && event.sessionId !== query.sessionId) return false;
  if (query.kinds && !query.kinds.includes(event.kind)) return false;
  if (query.since && Date.parse(event.ts) < query.since.getTime()) return false;
  return true;
}

/** Events in arrival order. One file at a time. Lines that do not parse are skipped. */
export function readEvents(root: string, query: ReadQuery = {}): BlackBoxEvent[] {
  const events: BlackBoxEvent[] = [];
  for (const file of logFiles(root)) {
    for (const row of rowsIn(file, false)) {
      if (row.event && matches(row.event, query)) events.push(row.event);
    }
  }
  return events;
}
