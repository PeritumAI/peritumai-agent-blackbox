import { describe, expect, it } from 'vitest';
import pkg from '../../package.json' with { type: 'json' };

describe('package.json', () => {
  it('has one runtime dependency, Seatbelt, on an exact file path', () => {
    expect(pkg.dependencies).toEqual({ '@peritumai/seatbelt': 'file:../peritumai-agent-seatbelt' });
  });

  it('pins the dev dependencies from the phase 0 answers', () => {
    expect(pkg.devDependencies).toEqual({
      typescript: '6.0.3',
      tsup: '9.0.0',
      vitest: '5.1.2',
      '@vitest/coverage-v8': '5.1.2',
      '@types/node': '24.19.5',
      eslint: '10.16.0',
      'typescript-eslint': '8.75.0',
    });
  });
});
