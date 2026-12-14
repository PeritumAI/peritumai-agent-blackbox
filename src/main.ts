import { parseArgv } from './args.js';
import { runAnchor } from './commands/anchor.js';
import { runHook } from './commands/hook.js';
import { runInit } from './commands/init.js';
import { runLog } from './commands/log.js';
import { runReport } from './commands/report.js';
import { listRules, testRules } from './commands/rules.js';
import { runStatus } from './commands/status.js';
import { runTrash } from './commands/trash.js';
import { runUninstall } from './commands/uninstall.js';
import { runVerify } from './commands/verify.js';
import { helpText } from './help.js';
import type { Io } from './io.js';
import { version } from './version.js';

function notReady(name: string, io: Io): number {
  io.stderr.write(`blackbox ${name} is not available yet.\n`);
  return 1;
}

function dispatch(argv: string[], io: Io): number | Promise<number> {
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
  if (parsed.command[0] === 'hook') return runHook(parsed.positionals[0] ?? '', io);
  if (parsed.command[0] === 'log') return runLog(parsed, io);
  if (parsed.command[0] === 'report') return runReport(parsed, io);
  if (parsed.command[0] === 'verify') return runVerify(parsed, io);
  if (parsed.command[0] === 'anchor') return runAnchor(io);
  if (parsed.command[0] === 'init') return runInit(parsed, io);
  if (parsed.command[0] === 'uninstall') return runUninstall(parsed, io);
  if (parsed.command[0] === 'status') return runStatus(io);
  if (parsed.command[0] === 'trash') return runTrash(parsed, io);
  return notReady(name, io);
}

/** Tests and the bin entry both call this. The bin always runs it, including through a link. */
export function main(argv: string[], io?: Partial<Io>): number | Promise<number> {
  const stdout = io?.stdout ?? { write(chunk: string) { process.stdout.write(chunk); } };
  const stderr = io?.stderr ?? { write(chunk: string) { process.stderr.write(chunk); } };
  const full: Io = {
    stdout,
    stderr,
    env: io?.env ?? process.env,
    cwd: io?.cwd ?? process.cwd(),
    isTTY: io?.isTTY ?? Boolean(process.stdout.isTTY),
    columns: io?.columns ?? process.stdout.columns ?? 80,
    ...(io?.readStdin ? { readStdin: io.readStdin } : {}),
  };
  try {
    return dispatch(argv, full);
  } catch {
    if (argv[0] === 'hook') return 0;
    stderr.write('Black Box: internal error\n');
    return 1;
  }
}
