import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
const calls = 21;
const seeded = 10_000;
const dir = mkdtempSync(path.join(tmpdir(), 'blackbox-bench-'));
mkdirSync(path.join(dir, '.git'));

function percentile(samples, p) {
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function draft(n) {
  return {
    v: 1,
    agent: 'claude-code',
    sessionId: 'bench',
    cwd: dir,
    kind: 'notification',
    hookEvent: 'Notification',
    input: { n },
  };
}

const api = await import(pathToFileURL(path.join(root, 'dist', 'api.js')).href);

const seededAt = performance.now();
const built = api.appendEvents(
  Array.from({ length: seeded }, (_, n) => draft(n)),
  { root: dir },
);
if (!built.ok) {
  console.error('seed failed');
  process.exitCode = 1;
}
console.log(`seed ${seeded} events: ${(performance.now() - seededAt).toFixed(0)} ms`);

const appends = [];
for (let i = 0; i < calls; i += 1) {
  const started = performance.now();
  const result = api.appendEvents([draft(seeded + i)], { root: dir });
  appends.push(performance.now() - started);
  if (!result.ok) {
    console.error('in-process append failed');
    process.exitCode = 1;
  }
}

function payload(name) {
  return JSON.stringify({
    hook_event_name: name,
    session_id: 'bench',
    cwd: dir,
    tool_name: 'Bash',
    tool_input: { command: 'ls' },
    ...(name === 'PostToolUse' ? { tool_response: 'ok' } : {}),
  });
}

function spawned(name) {
  const samples = [];
  for (let i = 0; i < calls; i += 1) {
    const started = performance.now();
    const result = spawnSync(process.execPath, [cli, 'hook', 'claude'], {
      cwd: dir,
      input: payload(name),
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, APPDATA: dir, HOME: dir, USERPROFILE: dir, CLAUDE_PROJECT_DIR: '' },
    });
    samples.push(performance.now() - started);
    if (result.status !== 0 || result.stdout !== '') {
      console.error(`spawned ${name} failed`, result.status, result.stderr);
      process.exitCode = 1;
    }
  }
  return samples;
}

const pre = spawned('PreToolUse');
const post = spawned('PostToolUse');

console.log(`append median ms: ${percentile(appends, 50).toFixed(1)}`);
console.log(`preToolUse median ms: ${percentile(pre, 50).toFixed(1)}`);
console.log(`preToolUse p95 ms: ${percentile(pre, 95).toFixed(1)}`);
console.log(`postToolUse median ms: ${percentile(post, 50).toFixed(1)}`);
console.log(`postToolUse p95 ms: ${percentile(post, 95).toFixed(1)}`);
console.log('processes the agent waits for per tool call: Claude 1 (PreToolUse)');

const snapDir = mkdtempSync(path.join(tmpdir(), 'blackbox-bench-snap-'));
mkdirSync(path.join(snapDir, '.git'));
const src = path.join(snapDir, 'src');
mkdirSync(src);
for (let i = 0; i < 200; i += 1) writeFileSync(path.join(src, `f${i}.txt`), `file ${i}\n`);
const snapPayload = JSON.stringify({
  hook_event_name: 'PreToolUse',
  session_id: 'bench',
  cwd: snapDir,
  tool_name: 'Bash',
  tool_input: { command: 'rm -rf src' },
});
const snaps = [];
for (let i = 0; i < calls; i += 1) {
  const started = performance.now();
  const result = spawnSync(process.execPath, [cli, 'hook', 'claude'], {
    cwd: snapDir,
    input: snapPayload,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, APPDATA: snapDir, HOME: snapDir, USERPROFILE: snapDir, CLAUDE_PROJECT_DIR: '' },
  });
  snaps.push(performance.now() - started);
  if (result.status !== 0 || result.stdout !== '') {
    console.error('spawned snapshot failed', result.status, result.stdout, result.stderr);
    process.exitCode = 1;
  }
}
console.log(`snapshot rm median ms: ${percentile(snaps, 50).toFixed(1)}`);
console.log(`snapshot rm p95 ms: ${percentile(snaps, 95).toFixed(1)}`);

const bigRoot = mkdtempSync(path.join(tmpdir(), 'blackbox-bench-big-'));
mkdirSync(path.join(bigRoot, '.git'));
const big = path.join(bigRoot, 'big');
mkdirSync(big);
for (let i = 0; i < 5000; i += 1) writeFileSync(path.join(big, `f${i}.txt`), 'x\n');
const bigPayload = JSON.stringify({
  hook_event_name: 'PreToolUse',
  session_id: 'bench',
  cwd: bigRoot,
  tool_name: 'Bash',
  tool_input: { command: 'rm -rf big' },
});
const bigStarted = performance.now();
const bigResult = spawnSync(process.execPath, [cli, 'hook', 'claude'], {
  cwd: bigRoot,
  input: bigPayload,
  encoding: 'utf8',
  windowsHide: true,
  timeout: 15000,
  env: { ...process.env, APPDATA: bigRoot, HOME: bigRoot, USERPROFILE: bigRoot, CLAUDE_PROJECT_DIR: '' },
});
const bigMs = performance.now() - bigStarted;
const bigMode = bigResult.stdout.includes('"permissionDecision":"ask"') ? 'ask' : bigResult.stdout === '' ? 'done' : 'unexpected';
console.log(`snapshot 5000 ms: ${bigMs.toFixed(1)} ${bigMode}`);
if (bigMode === 'unexpected' || bigMs > 5000 || bigResult.status !== 0) {
  console.error('5000-file snapshot exceeded 5 s or failed', bigResult.status, bigResult.stdout, bigResult.stderr);
  process.exitCode = 1;
}

rmSync(dir, { recursive: true, force: true });
rmSync(bigRoot, { recursive: true, force: true });
rmSync(snapDir, { recursive: true, force: true });
