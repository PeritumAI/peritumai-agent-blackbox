export interface ParsedArgs {
  ok: true;
  command: string[];
  flags: Record<string, string | true>;
  positionals: string[];
}

export interface ArgsError {
  ok: false;
  error: string;
}

type FlagKind = 'bool' | 'value';

interface Spec {
  name: string;
  flags: Record<string, FlagKind>;
  min: number;
  max: number;
  children?: Spec[];
}

const shared: Record<string, FlagKind> = { help: 'bool', version: 'bool' };

function spec(name: string, flags: Record<string, FlagKind>, min: number, max: number, children?: Spec[]): Spec {
  return { name, flags: { ...shared, ...flags }, min, max, ...(children ? { children } : {}) };
}

const tree: Spec[] = [
  spec('init', { claude: 'bool', cursor: 'bool', user: 'bool', yes: 'bool', strict: 'bool', force: 'bool' }, 0, 0),
  spec('hook', {}, 1, 2),
  spec('log', { session: 'value', since: 'value', only: 'value', json: 'bool' }, 0, 0),
  spec('verify', { quiet: 'bool' }, 0, 0),
  spec('report', { session: 'value', since: 'value', out: 'value', open: 'bool', all: 'bool' }, 0, 0),
  spec('trash', {}, 0, 0, [
    spec('list', {}, 0, 0),
    spec('show', {}, 1, 1),
    spec('restore', { to: 'value', force: 'bool' }, 1, 1),
    spec('purge', { older: 'value' }, 0, 0),
  ]),
  spec('rules', {}, 0, 0, [
    spec('list', { json: 'bool' }, 0, 0),
    spec('test', { tool: 'value', cwd: 'value', branch: 'value', json: 'bool' }, 1, 1),
  ]),
  spec('status', {}, 0, 0),
  spec('anchor', {}, 0, 0),
  spec('uninstall', { purge: 'bool', yes: 'bool' }, 0, 0),
];

function knownFlags(commands: Spec[], into = new Map<string, FlagKind>()): Map<string, FlagKind> {
  for (const command of commands) {
    for (const [name, kind] of Object.entries(command.flags)) into.set(name, kind);
    if (command.children) knownFlags(command.children, into);
  }
  return into;
}

function split(argv: string[], known: Map<string, FlagKind>): ArgsError | { flags: Record<string, string | true>; words: string[] } {
  const flags: Record<string, string | true> = {};
  const words: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token === '--') {
      words.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const body = token.slice(2);
      const eq = body.indexOf('=');
      const name = eq === -1 ? body : body.slice(0, eq);
      const kind = known.get(name);
      if (!name || !kind) return { ok: false, error: `Unknown option --${name}.` };
      if (eq !== -1) {
        if (kind !== 'value') return { ok: false, error: `Option --${name} does not take a value.` };
        flags[name] = body.slice(eq + 1);
        continue;
      }
      if (kind === 'value') {
        const next = argv[i + 1];
        if (next === undefined || next === '--' || next.startsWith('-')) {
          return { ok: false, error: `Option --${name} requires a value.` };
        }
        flags[name] = next;
        i += 1;
        continue;
      }
      flags[name] = true;
      continue;
    }
    if (token.startsWith('-') && token.length > 1) return { ok: false, error: `Unknown option ${token}.` };
    words.push(token);
  }
  return { flags, words };
}

export function parseArgv(argv: string[]): ParsedArgs | ArgsError {
  const parts = split(argv, knownFlags(tree));
  if ('ok' in parts) return parts;
  const { flags, words } = parts;
  let command: string[] = [];
  let chosen: Spec | undefined;
  let positionals = words;
  if (words.length > 0) {
    const top = tree.find((item) => item.name === words[0]);
    if (!top) return { ok: false, error: `Unknown command ${words[0] ?? ''}.` };
    command = [top.name];
    chosen = top;
    positionals = words.slice(1);
    if (top.children) {
      const childName = positionals[0];
      if (!childName) {
        if (flags.help !== true && flags.version !== true) {
          return { ok: false, error: `Missing subcommand for ${top.name}.` };
        }
      } else {
        const child = top.children.find((item) => item.name === childName);
        if (!child) return { ok: false, error: `Unknown command ${top.name} ${childName}.` };
        command = [top.name, child.name];
        chosen = child;
        positionals = positionals.slice(1);
      }
    }
  }
  if (chosen) {
    const allowed = new Set(Object.keys(chosen.flags));
    for (const name of Object.keys(flags)) {
      if (!allowed.has(name)) return { ok: false, error: `Unknown option --${name} for ${command.join(' ')}.` };
    }
    const relaxed = flags.help === true || flags.version === true;
    if (!relaxed && positionals.length < chosen.min) return { ok: false, error: `Missing argument for ${command.join(' ')}.` };
    if (positionals.length > chosen.max) return { ok: false, error: `Unexpected argument ${positionals[chosen.max] ?? ''}.` };
  }
  return { ok: true, command, flags, positionals };
}
