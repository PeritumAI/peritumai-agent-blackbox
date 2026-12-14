import type { ParsedArgs } from '../args.js';
import { verifyChain } from '../core/verify.js';
import type { Io } from '../io.js';
import { projectRoot } from '../core/paths.js';

function line(result: ReturnType<typeof verifyChain>): string {
  if (result.ok) {
    if (result.seq === 0) return 'chain ok\nseq 0\n';
    return `chain ok\nseq ${result.seq}\nhash ${result.hash}\n`;
  }
  if (result.tail) {
    const span = result.tail.from === result.tail.to ? String(result.tail.from) : `${result.tail.from}\u2013${result.tail.to}`;
    const after = result.tail.afterLine !== undefined ? ` (after line ${result.tail.afterLine})` : '';
    return `missing seq ${span}${after}\n`;
  }
  return `${result.problem} seq ${result.seq} file ${result.file} line ${result.line}\n`;
}

/** Exit 1 on the first chain problem. `--quiet` prints only that line. */
export function runVerify(parsed: ParsedArgs, io: Io): number {
  const result = verifyChain(projectRoot(io.cwd));
  const quiet = parsed.flags.quiet === true;
  if (!quiet) {
    for (const warning of result.warnings) io.stderr.write(`Black Box: ${warning}\n`);
  }
  if (result.ok) {
    if (!quiet) io.stdout.write(line(result));
    return 0;
  }
  io.stdout.write(line(result));
  return 1;
}
