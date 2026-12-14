/** Unified diff for the small JSON files `init` edits. */
export function unifiedDiff(name: string, before: string, after: string): string {
  if (before === after) return '';
  const a = before.split('\n');
  const b = after.split('\n');
  const rows = hunk(a, b);
  return [`--- ${name}`, `+++ ${name}`, ...rows, ''].join('\n');
}

function hunk(a: string[], b: string[]): string[] {
  const n = a.length;
  const m = b.length;
  if (n * m > 250_000) return coarse(a, b);
  const dp: number[] = new Array((n + 1) * (m + 1)).fill(0);
  const at = (i: number, j: number): number => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[at(i, j)] = a[i] === b[j] ? (dp[at(i + 1, j + 1)] ?? 0) + 1 : Math.max(dp[at(i + 1, j)] ?? 0, dp[at(i, j + 1)] ?? 0);
    }
  }
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      lines.push(` ${a[i] ?? ''}`);
      i += 1;
      j += 1;
    } else if ((dp[at(i + 1, j)] ?? 0) >= (dp[at(i, j + 1)] ?? 0)) {
      lines.push(`-${a[i] ?? ''}`);
      i += 1;
    } else {
      lines.push(`+${b[j] ?? ''}`);
      j += 1;
    }
  }
  while (i < n) {
    lines.push(`-${a[i] ?? ''}`);
    i += 1;
  }
  while (j < m) {
    lines.push(`+${b[j] ?? ''}`);
    j += 1;
  }
  return lines;
}

function coarse(a: string[], b: string[]): string[] {
  return [...a.map((line) => `-${line}`), ...b.map((line) => `+${line}`)];
}
