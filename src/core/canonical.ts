/** Keys sorted at every level, no whitespace, `undefined` omitted. Numbers follow `JSON.stringify`. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value)) ?? 'null';
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortValue(item));
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) sorted[key] = sortValue(source[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Strings longer than `maxChars` keep the first `maxChars` and then
 * `…⟦truncated n chars⟧`, where `n` is how many characters were cut.
 */
export function truncateDeep(value: unknown, maxChars: number): unknown {
  if (typeof value === 'string') {
    if (value.length <= maxChars) return value;
    const cut = value.length - maxChars;
    return `${value.slice(0, Math.max(0, maxChars))}…⟦truncated ${cut} chars⟧`;
  }
  if (Array.isArray(value)) return value.map((item) => truncateDeep(item, maxChars));
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) out[key] = truncateDeep(source[key], maxChars);
    return out;
  }
  return value;
}
