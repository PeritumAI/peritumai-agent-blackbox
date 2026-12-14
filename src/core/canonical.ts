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
 * Keep the first `maxChars`. `extraCut` counts characters already removed,
 * so `n` in `…⟦truncated n chars⟧` is the full number cut.
 */
export function truncateString(value: string, maxChars: number, extraCut = 0): string {
  const room = Math.max(0, maxChars);
  if (value.length <= room && extraCut <= 0) return value;
  const kept = value.slice(0, room);
  const cut = value.length - kept.length + Math.max(0, extraCut);
  if (cut <= 0) return value;
  return `${kept}…⟦truncated ${cut} chars⟧`;
}

/** Strings longer than `maxChars` keep the first `maxChars` and then `…⟦truncated n chars⟧`. */
export function truncateDeep(value: unknown, maxChars: number): unknown {
  if (typeof value === 'string') return truncateString(value, maxChars);
  if (Array.isArray(value)) return value.map((item) => truncateDeep(item, maxChars));
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) out[key] = truncateDeep(source[key], maxChars);
    return out;
  }
  return value;
}
