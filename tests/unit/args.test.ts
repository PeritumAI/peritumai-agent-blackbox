import { describe, expect, it } from 'vitest';
import { parseArgv } from '../../src/args.js';
import fixtures from '../fixtures/paths.json' with { type: 'json' };

describe('parseArgv', () => {
  it('parses rules list and rules test', () => {
    const list = parseArgv(['rules', 'list', '--json']);
    expect(list).toEqual({ ok: true, command: ['rules', 'list'], flags: { json: true }, positionals: [] });
    const test = parseArgv(['rules', 'test', 'rm -rf ../outside/folder', '--tool', 'Bash', '--cwd', fixtures.posix]);
    expect(test).toEqual({
      ok: true,
      command: ['rules', 'test'],
      flags: { tool: 'Bash', cwd: fixtures.posix },
      positionals: ['rm -rf ../outside/folder'],
    });
  });

  it('keeps a Windows path flag and a -- positional', () => {
    const restore = parseArgv(['trash', 'restore', 't_1', '--to', fixtures.windows, '--force']);
    expect(restore).toMatchObject({
      ok: true,
      command: ['trash', 'restore'],
      flags: { to: fixtures.windows, force: true },
      positionals: ['t_1'],
    });
    const dashed = parseArgv(['rules', 'test', '--', '--force']);
    expect(dashed).toMatchObject({ ok: true, positionals: ['--force'] });
  });

  it('accepts --key=value', () => {
    const parsed = parseArgv(['log', '--since=2h', '--only', 'blocked,asked']);
    expect(parsed).toMatchObject({ ok: true, flags: { since: '2h', only: 'blocked,asked' } });
  });

  it('rejects an unknown command, a missing argument and an unknown option', () => {
    expect(parseArgv(['nope'])).toMatchObject({ ok: false });
    expect(parseArgv(['rules', 'test'])).toMatchObject({ ok: false });
    expect(parseArgv(['init', '--not-a-flag'])).toMatchObject({ ok: false });
    expect(parseArgv(['hook'])).toMatchObject({ ok: false });
  });

  it('allows --help without the required positional', () => {
    const parsed = parseArgv(['rules', 'test', '--help']);
    expect(parsed).toMatchObject({ ok: true, command: ['rules', 'test'], flags: { help: true } });
  });

  it('parses init --strict and hook agent plus event', () => {
    expect(parseArgv(['init', '--claude', '--strict', '--yes'])).toMatchObject({
      ok: true,
      command: ['init'],
      flags: { claude: true, strict: true, yes: true },
    });
    expect(parseArgv(['hook', 'claude', 'PreToolUse'])).toMatchObject({
      ok: true,
      command: ['hook'],
      positionals: ['claude', 'PreToolUse'],
    });
    expect(parseArgv(['--version'])).toMatchObject({ ok: true, command: [], flags: { version: true } });
  });
});
