import {
  currentBranch,
  decide,
  findProjectRoot,
  formatRulesTest,
  listedRules,
  loadRules,
  rulesJson,
  rulesTable,
} from '@peritumai/seatbelt';
import type { ParsedArgs } from '../args.js';
import type { Io } from '../io.js';
import { shouldColor } from '../ui/term.js';

function warn(io: Io, lines: string[]): void {
  for (const line of lines) io.stderr.write(`${line}\n`);
}

/** Same text as Seatbelt's `rules list`. */
export function listRules(parsed: ParsedArgs, io: Io): number {
  const loaded = loadRules({ projectRoot: findProjectRoot(io.cwd) });
  warn(io, loaded.warnings);
  const rows = listedRules(loaded.rules, loaded.customRules, loaded.loosened);
  const color = shouldColor({ isTTY: io.isTTY, env: io.env });
  io.stdout.write(parsed.flags.json === true ? rulesJson(rows) : rulesTable(rows, io.columns, color));
  return 0;
}

/**
 * Same text as Seatbelt's `rules test`.
 * `blackBox: true` so snapshot rules fill `snapshotTargets`.
 */
export function testRules(parsed: ParsedArgs, io: Io): number {
  const command = parsed.positionals[0] ?? '';
  const cwd = typeof parsed.flags.cwd === 'string' ? parsed.flags.cwd : io.cwd;
  const requested = typeof parsed.flags.tool === 'string' ? parsed.flags.tool : 'Bash';
  const lower = requested.toLowerCase();
  const tool = lower === 'mcp' ? command : requested;
  const branch = typeof parsed.flags.branch === 'string' ? parsed.flags.branch : () => currentBranch(cwd);
  const root = findProjectRoot(cwd);
  const loaded = loadRules({ projectRoot: root });
  warn(io, loaded.warnings);
  const input = lower === 'mcp' ? { tool: command } : lower === 'bash' ? { command } : { file_path: command };
  const decision = decide(
    {
      agent: 'claude-code',
      sessionId: 'rules-test',
      cwd,
      kind: 'pre_tool',
      tool,
      input,
      raw: { command, tool },
    },
    loaded,
    {
      projectRoot: root,
      ...(branch ? { branch } : {}),
      blackBox: true,
    },
  );
  const color = shouldColor({ isTTY: io.isTTY, env: io.env });
  const text = parsed.flags.json === true ? `${JSON.stringify(decision)}\n` : formatRulesTest(decision, loaded, root, color);
  io.stdout.write(text);
  return 0;
}
