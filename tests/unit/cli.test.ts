import { describe, expect, it } from 'vitest';
import { main } from '../../src/main.js';

function run(argv: string[], env: NodeJS.ProcessEnv = {}): { code: number; stdout: string; stderr: string } {
  let stdout = '';
  let stderr = '';
  const code = main(argv, {
    stdout: { write(chunk: string) { stdout += chunk; } },
    stderr: { write(chunk: string) { stderr += chunk; } },
    env,
    cwd: process.cwd(),
    isTTY: false,
    columns: 80,
  });
  return { code, stdout, stderr };
}

describe('main', () => {
  it('prints help and the version', () => {
    const help = run(['--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('blackbox init');
    expect(help.stdout).toContain('rules');
    expect(help.stdout).not.toMatch(/tamper-proof|unbreakable|guaranteed recovery/i);
    const version = run(['--version']);
    expect(version).toMatchObject({ code: 0, stdout: '0.0.0\n' });
    expect(run(['rules', '--help']).stdout).toContain('rules list');
    expect(run(['rules', 'test', '--help']).stdout).toContain('--tool PowerShell');
  });

  it('fail-opens a hook call: exit 0 and no output', () => {
    for (const argv of [['hook', 'claude'], ['hook'], ['hook', 'claude', 'PreToolUse', 'extra']]) {
      const result = run(argv);
      expect(result.code).toBe(0);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('');
    }
  });

  it('says a later command is not available yet', () => {
    const result = run(['init']);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/not available yet/);
    expect(result.stdout).toBe('');
  });
});
