import { describe, expect, it } from 'vitest';
import { main } from '../../src/main.js';

function run(argv: string[], env: NodeJS.ProcessEnv = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  let stdout = '';
  let stderr = '';
  return Promise.resolve(
    main(argv, {
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write(chunk: string) { stderr += chunk; } },
      env,
      cwd: process.cwd(),
      isTTY: false,
      columns: 80,
      readStdin: async () => '',
    }),
  ).then((code) => ({ code, stdout, stderr }));
}

describe('main', () => {
  it('prints help and the version', async () => {
    const help = await run(['--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('blackbox init');
    expect(help.stdout).toContain('rules');
    expect(help.stdout).not.toMatch(/tamper-proof|unbreakable|guaranteed recovery/i);
    const version = await run(['--version']);
    expect(version).toMatchObject({ code: 0, stdout: '1.0.2\n' });
    expect((await run(['rules', '--help'])).stdout).toContain('rules list');
    expect((await run(['rules', 'test', '--help'])).stdout).toContain('--tool PowerShell');
  });

  it('fail-opens a hook call: exit 0 and no output', async () => {
    for (const argv of [['hook', 'claude'], ['hook'], ['hook', 'claude', 'PreToolUse', 'extra']]) {
      const result = await run(argv);
      expect(result.code).toBe(0);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('');
    }
  });

  it('offers the incident report', async () => {
    const result = await run(['report', '--help']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('incident report');
    expect(result.stderr).not.toContain('not available');
  });
});
