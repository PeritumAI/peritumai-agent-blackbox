import { describe, expect, it } from 'vitest';
import { canonicalJson, truncateDeep } from '../../src/core/canonical.js';

describe('canonicalJson', () => {
  it('sorts keys, drops undefined, and keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: true, c: undefined } })).toBe('{"a":{"d":true},"b":1}');
    expect(canonicalJson([3, { z: 1, y: 2 }])).toBe('[3,{"y":2,"z":1}]');
    expect(canonicalJson({ n: 1.5, z: null })).toBe('{"n":1.5,"z":null}');
  });
});

describe('truncateDeep', () => {
  it('marks how many characters were cut', () => {
    expect(truncateDeep('hello', 10)).toBe('hello');
    expect(truncateDeep('hello world', 5)).toBe('hello…⟦truncated 6 chars⟧');
    expect(truncateDeep({ cmd: 'hello world', n: 1 }, 5)).toEqual({ cmd: 'hello…⟦truncated 6 chars⟧', n: 1 });
    expect(truncateDeep(['hello world'], 5)).toEqual(['hello…⟦truncated 6 chars⟧']);
  });
});
