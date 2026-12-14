import { CLAUDE_CODE_MIN_VERSION, claudeCodeVersion } from '@peritumai/seatbelt';

type Version = Awaited<ReturnType<typeof claudeCodeVersion>>;

/** Same sentences Seatbelt prints. The version check itself is `claudeCodeVersion`. */
export function olderClaudeText(version: string): string {
  const min = CLAUDE_CODE_MIN_VERSION;
  return `Claude Code ${version} is older than ${min}. Seatbelt's hooks need ${min} or later, otherwise they silently do nothing. Update Claude Code (\`claude update\`), then run init again.`;
}

export function missingClaudeText(): string {
  return `Seatbelt needs Claude Code ${CLAUDE_CODE_MIN_VERSION} or later.`;
}

export function claudeVersionLine(result: Version): string {
  if (!result.found) return 'claude code: not found';
  if (result.ok) return `claude code: ${result.version} (ok)`;
  return `claude code: ${result.version} (too old, need ${CLAUDE_CODE_MIN_VERSION})`;
}
