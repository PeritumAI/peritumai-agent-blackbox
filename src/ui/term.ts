export type StatusName = 'recorded' | 'allowed' | 'snapshot' | 'not-saved' | 'asked' | 'blocked' | 'error' | 'recovered' | 'tamper';
export type TermColor = 'dim' | 'cyan' | 'yellow' | 'redBold' | 'magenta';

const CODES: Record<TermColor, string> = {
  dim: '\u001b[2m',
  cyan: '\u001b[36m',
  yellow: '\u001b[33m',
  redBold: '\u001b[1;31m',
  magenta: '\u001b[35m',
};

const COLOR_OF: Record<StatusName, TermColor> = {
  recorded: 'dim',
  allowed: 'dim',
  snapshot: 'cyan',
  'not-saved': 'yellow',
  asked: 'yellow',
  blocked: 'redBold',
  error: 'magenta',
  recovered: 'dim',
  tamper: 'redBold',
};

const SYMBOLS: Record<StatusName, { utf: string; ascii: string }> = {
  recorded: { utf: '·', ascii: '.' },
  allowed: { utf: '●', ascii: '*' },
  snapshot: { utf: '◆', ascii: '+' },
  'not-saved': { utf: '◐', ascii: '?' },
  asked: { utf: '◐', ascii: '?' },
  blocked: { utf: '■', ascii: 'x' },
  error: { utf: '!', ascii: '!' },
  recovered: { utf: '·', ascii: '.' },
  tamper: { utf: '⚠', ascii: '!!' },
};

const LABELS: Record<StatusName, string> = {
  recorded: 'RECORDED',
  allowed: 'ALLOWED',
  snapshot: 'SNAPSHOT',
  'not-saved': 'NOT SAVED',
  asked: 'ASKED',
  blocked: 'BLOCKED',
  error: 'ERROR',
  recovered: 'RECOVERED',
  tamper: 'TAMPER',
};

export interface TermLook {
  color: boolean;
  unicode: boolean;
}

/** A non-empty NO_COLOR wins over FORCE_COLOR. https://no-color.org */
export function shouldColor(opts: { isTTY: boolean; env: NodeJS.ProcessEnv }): boolean {
  if (opts.env.NO_COLOR !== undefined && opts.env.NO_COLOR !== '') return false;
  if (opts.env.FORCE_COLOR === '0') return false;
  if (opts.env.FORCE_COLOR !== undefined && opts.env.FORCE_COLOR !== '') return true;
  return opts.isTTY;
}

export function supportsUnicode(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): boolean {
  if (env.TERM === 'dumb') return false;
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
  if (locale.length > 0 && !/utf-?8/i.test(locale)) return false;
  if (/utf-?8/i.test(locale)) return true;
  if (platform === 'win32') return Boolean(env.WT_SESSION || env.TERM_PROGRAM);
  return true;
}

export function paint(text: string, color: TermColor, enabled: boolean): string {
  if (!enabled) return text;
  return `${CODES[color]}${text}\u001b[0m`;
}

export function escapeForTerminal(text: string): string {
  return text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b./g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
}

function charWidth(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) return 0;
  if (cp >= 0x300 && cp <= 0x36f) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    cp === 0x2329 ||
    cp === 0x232a ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  ) {
    return 2;
  }
  return 1;
}

export function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) width += charWidth(char);
  return width;
}

export function truncate(text: string, width: number, ascii = false): string {
  if (width <= 0) return '';
  if (displayWidth(text) <= width) return text;
  const mark = ascii ? '...' : '…';
  const markWidth = ascii ? 3 : 1;
  if (width < markWidth) {
    let out = '';
    let used = 0;
    for (const char of text) {
      const next = charWidth(char);
      if (used + next > width) break;
      out += char;
      used += next;
    }
    return out;
  }
  let used = 0;
  let out = '';
  for (const char of text) {
    const next = charWidth(char);
    if (used + next > width - markWidth) break;
    out += char;
    used += next;
  }
  return out + mark;
}

export function formatStatus(kind: StatusName, look: TermLook): string {
  const symbol = look.unicode ? SYMBOLS[kind].utf : SYMBOLS[kind].ascii;
  return paint(`${symbol} ${LABELS[kind]}`, COLOR_OF[kind], look.color);
}

export function headerLine(project: string, events: number, chainOk: boolean, look: TermLook): string {
  const mark = chainOk ? (look.unicode ? '✓' : 'OK') : look.unicode ? '✗' : 'X';
  const brand = paint('PeritumAI', 'cyan', look.color);
  return `${brand} Black Box · ${escapeForTerminal(project)} · ${events} events · chain ${mark}`;
}

export function formatTimelineRow(
  row: { time: string; status: StatusName; tool: string; detail: string; rule?: string },
  look: TermLook & { columns: number; plain: boolean },
): string {
  const detail = escapeForTerminal(row.detail);
  const tool = escapeForTerminal(row.tool);
  const rule = escapeForTerminal(row.rule ?? '');
  if (look.plain) return [row.time, LABELS[row.status], tool, detail, rule].join('\t');
  const symbol = look.unicode ? SYMBOLS[row.status].utf : SYMBOLS[row.status].ascii;
  const status = paint(`${symbol} ${LABELS[row.status].padEnd(9, ' ')}`, COLOR_OF[row.status], look.color);
  const shown = truncate(detail, Math.max(0, look.columns - 30), !look.unicode);
  const time = paint(row.time, 'dim', look.color);
  const rulePart = rule.length > 0 ? `  ${paint(rule, 'dim', look.color)}` : '';
  return `${time}  ${status}  ${tool.padEnd(6, ' ')}  ${shown}${rulePart}`;
}
