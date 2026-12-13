import { describe, expect, it } from 'vitest';
import {
  escapeForTerminal,
  formatStatus,
  formatTimelineRow,
  headerLine,
  shouldColor,
  supportsUnicode,
  truncate,
} from '../../src/ui/term.js';

const ansi = /\u001b\[/;

describe('shouldColor', () => {
  it('lets a non-empty NO_COLOR win over FORCE_COLOR', () => {
    expect(shouldColor({ isTTY: true, env: { NO_COLOR: '1', FORCE_COLOR: '1' } })).toBe(false);
    expect(shouldColor({ isTTY: false, env: { FORCE_COLOR: '1' } })).toBe(true);
    expect(shouldColor({ isTTY: true, env: { FORCE_COLOR: '0' } })).toBe(false);
    expect(shouldColor({ isTTY: false, env: {} })).toBe(false);
    expect(shouldColor({ isTTY: true, env: {} })).toBe(true);
  });
});

describe('supportsUnicode', () => {
  it('follows the locale, and old Windows consoles fall back', () => {
    expect(supportsUnicode({ LANG: 'C.UTF-8' }, 'linux')).toBe(true);
    expect(supportsUnicode({ LANG: 'C' }, 'linux')).toBe(false);
    expect(supportsUnicode({ TERM: 'dumb', LANG: 'C.UTF-8' }, 'linux')).toBe(false);
    expect(supportsUnicode({}, 'win32')).toBe(false);
    expect(supportsUnicode({ WT_SESSION: '1' }, 'win32')).toBe(true);
  });
});

describe('escapeForTerminal', () => {
  it('strips ANSI, OSC and other control characters', () => {
    expect(escapeForTerminal('a\u001b[31mred\u001b[0m')).toBe('ared');
    expect(escapeForTerminal('a\u001b]0;title\u0007b')).toBe('ab');
    expect(escapeForTerminal('a\u0000b\u007fc\n')).toBe('abc');
  });
});

describe('truncate', () => {
  it('cuts on display width and keeps an ellipsis', () => {
    expect(truncate('abcdef', 4, false)).toBe('abc…');
    expect(truncate('abcdef', 4, true)).toBe('a...');
    expect(truncate('你好世界', 3, false)).toBe('你…');
    expect(truncate('hi', 10, false)).toBe('hi');
  });
});

describe('formatStatus', () => {
  it('uses the design symbol and a word, with ASCII when Unicode is off', () => {
    const blocked = formatStatus('blocked', { color: false, unicode: true });
    expect(blocked).toBe('■ BLOCKED');
    expect(formatStatus('blocked', { color: false, unicode: false })).toBe('x BLOCKED');
    expect(formatStatus('asked', { color: false, unicode: true })).toBe('◐ ASKED');
    expect(formatStatus('snapshot', { color: false, unicode: false })).toBe('+ SNAPSHOT');
    expect(formatStatus('tamper', { color: false, unicode: false })).toBe('!! TAMPER');
    const colored = formatStatus('blocked', { color: true, unicode: true });
    expect(colored).toContain('BLOCKED');
    expect(ansi.test(colored)).toBe(true);
  });

  it('paints nothing when color is off', () => {
    expect(ansi.test(formatStatus('error', { color: false, unicode: true }))).toBe(false);
    expect(ansi.test(headerLine('demo', 3, true, { color: false, unicode: true }))).toBe(false);
  });
});

describe('headerLine', () => {
  it('paints only PeritumAI when color is on', () => {
    const line = headerLine('demo', 3, true, { color: true, unicode: true });
    expect(line).toContain('\u001b[36mPeritumAI\u001b[0m');
    expect(line).toContain('Black Box · demo · 3 events · chain ✓');
    expect(headerLine('demo', 0, false, { color: false, unicode: false })).toContain('chain X');
  });
});

describe('formatTimelineRow', () => {
  it('pads the status word and the tool, and truncates the detail', () => {
    const row = formatTimelineRow(
      { time: '14:02:11', status: 'blocked', tool: 'Bash', detail: 'rm -rf ../shared-assets', rule: 'SB-RM-OUTSIDE' },
      { columns: 80, color: false, unicode: true, plain: false },
    );
    expect(row).toContain('■ BLOCKED  ');
    expect(row).toContain('Bash  ');
    expect(row).toContain('SB-RM-OUTSIDE');
    expect(ansi.test(row)).toBe(false);
  });

  it('is tab-separated and has no symbols when plain', () => {
    const row = formatTimelineRow(
      { time: '14:02:11', status: 'blocked', tool: 'Bash', detail: 'rm -rf ../x', rule: 'SB-RM-OUTSIDE' },
      { columns: 40, color: true, unicode: true, plain: true },
    );
    expect(row).toBe('14:02:11\tBLOCKED\tBash\trm -rf ../x\tSB-RM-OUTSIDE');
    expect(ansi.test(row)).toBe(false);
  });

  it('escapes control characters in the detail', () => {
    const row = formatTimelineRow(
      { time: '14:02:11', status: 'allowed', tool: 'Bash', detail: 'echo \u001b[31mhi', rule: '' },
      { columns: 80, color: false, unicode: true, plain: true },
    );
    expect(row).toContain('echo hi');
    expect(row).not.toContain('\u001b');
  });
});
