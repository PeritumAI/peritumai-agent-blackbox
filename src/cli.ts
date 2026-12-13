import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgv } from './args.js';
import { listRules, testRules } from './commands/rules.js';
import { helpText } from './help.js';
import type { Io } from './io.js';
import { version } from './version.js';

function notReady(name: string, io: Io): number {
  io.stderr.write(`blackbox ${name} is not available yet.\n`);
  return 1;
}

function dispatch(argv: string[], io: Io): number {
  const parsed = parseArgv(argv);
  if (!parsed.ok) {
    if (argv[0] === 'hook') return 0;
    io.stderr.write(`${parsed.error}\n`);
    return 1;
  }
  if (parsed.flags.version === true && parsed.command.length === 0) {
    io.stdout.write(`${version}\n`);
    return 0;
  }
  if (parsed.flags.help === true || parsed.command.length === 0) {
    io.stdout.write(helpText(parsed.command));
    return 0;
  }
  if (parsed.flags.version === true) {
    io.stdout.write(`${version}\n`);
    return 0;
  }
  const name = parsed.command.join(' ');
  if (name === 'rules list') return listRules(parsed, io);
  if (name === 'rules test') return testRules(parsed, io);
  if (parsed.command[0] === 'hook') return 0;
  return notReady(name, io);
}

export function main(argv: string[], io?: Partial<Io>): number {
  const stdout = io?.stdout ?? { write(chunk: string) { process.stdout.write(chunk); } };
  const stderr = io?.stderr ?? { write(chunk: string) { process.stderr.write(chunk); } };
  const full: Io = {
    stdout,
    stderr,
    env: io?.env ?? process.env,
    cwd: io?.cwd ?? process.cwd(),
    isTTY: io?.isTTY ?? Boolean(process.stdout.isTTY),
    columns: io?.columns ?? process.stdout.columns ?? 80,
  };
  try {
    return dispatch(argv, full);
  } catch {
    if (argv[0] === 'hook') return 0;
    stderr.write('Black Box: internal error\n');
    return 1;
  }
}

const invoked = process.argv[1];
if (invoked && import.meta.url === pathToFileURL(path.resolve(invoked)).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch {
    process.exitCode = process.argv[2] === 'hook' ? 0 : 1;
  }
}
