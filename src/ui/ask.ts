import { readSync } from 'node:fs';
import type { Io } from '../io.js';

/** `y` or `yes`. `--yes` skips the prompt. A non-TTY without `--yes` does not apply. */
export function confirm(io: Io, prompt: string, yes: boolean): boolean {
  if (yes) return true;
  if (!io.isTTY) {
    io.stderr.write('Black Box: pass --yes to apply without a prompt.\n');
    return false;
  }
  io.stdout.write(`${prompt} [y/N] `);
  const buf = Buffer.alloc(64);
  try {
    const n = readSync(0, buf, 0, buf.length, null);
    const answer = buf.toString('utf8', 0, n).trim().toLowerCase();
    return answer === 'y' || answer === 'yes';
  } catch {
    return false;
  }
}
