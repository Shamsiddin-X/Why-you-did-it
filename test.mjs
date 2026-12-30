import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import engine from './engine.js';
const { analyze } = engine;
const log = (...items) => analyze(items.map((x) => JSON.stringify(x)).join('\n'));
const usage = (n) => ({
  type: 'event_msg',
  payload: {
    type: 'token_count',
    info: {
      total_token_usage: {
        input_tokens: n,
        cached_input_tokens: 5,
        output_tokens: 2,
        reasoning_output_tokens: 1,
      },
    },
  },
});
test('Codex cumulative snapshots and subset counters', () => {
  const r = log(usage(10), usage(22), usage(22));
  assert.deepEqual([r.total, r.input, r.cached, r.output], [24, 17, 5, 2]);
});
test('Claude repeated message IDs and cache writes', () => {
  const a = {
    type: 'assistant',
    message: {
      id: 'm',
      usage: {
        input_tokens: 12,
        cache_read_input_tokens: 2,
        cache_creation_input_tokens: 3,
        output_tokens: 4,
      },
      content: [{ type: 'tool_use', id: 't', name: 'Read', input: { file_path: 'secret.txt' } }],
    },
  };
  const r = log(a, a, {
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: 't', is_error: true }] },
  });
  assert.equal(r.total, 21);
  assert.equal(r.tools.read, 1);
  assert.equal(r.errors, 1);
  assert(!JSON.stringify(r).includes('secret'));
});
test('Edit breaks a repeat sequence', () => {
  const item = (payload) => ({ type: 'response_item', payload });
  const read = item({
    type: 'function_call',
    name: 'exec_command',
    arguments: '{"command":"cat a"}',
  });
  const r = log(
    read,
    read,
    item({ type: 'custom_tool_call', name: 'apply_patch' }),
    read,
    item({ type: 'function_call_output', output: 'Exit code: 1' }),
  );
  assert.equal(r.repeats, 1);
  assert.equal(r.tools.edit, 1);
  assert.equal(r.errors, 1);
});
test('Unknown logs and partial lines', () => {
  const r = analyze('{bad\n{}\nnull');
  assert.equal(r.invalid, 2);
  assert.equal(r.records, 0);
});

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
const first = { info: { role: 'user', id: 'user1' }, parts: [] };
const second = {
  info: {
    id: 'msg1',
    role: 'assistant',
    tokens: { input: 42, output: 10, reasoning: 5, cache: { read: 6, write: 3 } },
    time: { completed: 1234567890 },
  },
  parts: [
    {
      type: 'tool',
      tool: 'bash',
      callID: 'q',
      state: { status: 'error', input: { command: 'npm test' } },
    },
  ],
};
test('OpenCode export and error state', () => {
  const result = analyze(JSON.stringify({ info: {}, messages: [first, second] }, null, 2));
  assert.equal(result.total, 66);
  assert.equal(result.tools.test, 1);
  assert.equal(result.errors, 1);
  assert.equal(result.events[0].turn, 1);
});
test('Codex turns use deltas and ignore repeated snapshots', () => {
  const turn = { type: 'event_msg', payload: { type: 'user_message' } };
  assert.deepEqual(
    log(turn, usage(10), turn, usage(10), usage(30)).events.map((x) => [x.turn, x.total]),
    [
      [1, 12],
      [2, 20],
    ],
  );
});
test('Repeated reads only count within each session', () => {
  const a = log({
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'tool_use', name: 'Read', input: { path: 'xyz' } }],
    },
  });
  assert.equal(engine.summarize([a, a]).repeats, 0);
});
function setup(t) {
  const base = mkdtempSync(join(tmpdir(), 'why-'));
  t.after(() => rmSync(base, { force: true, recursive: true }));
  const env = {
    ...process.env,
    CODEX_HOME: base,
    CLAUDE_CONFIG_DIR: base,
    OPENCODE_DB: join(base, 'opencode.db'),
  };
  const run = (...args) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./cli.cjs', import.meta.url)), ...args],
      { encoding: 'utf8', env, stdio: 'pipe', maxBuffer: 8 * 1024 * 1024 },
    );
  return { base, env, run };
}
test('Auto discovery across providers, read-only SQLite and private exports', (t) => {
  const { base, env, run } = setup(t);
  for (const sub of ['sessions', 'projects']) mkdirSync(join(base, sub));
  writeFileSync(join(base, 'sessions', 'private.jsonl'), JSON.stringify(usage(100)));
  writeFileSync(
    join(base, 'projects', 'private.jsonl'),
    JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 50 } } }),
  );
  const db = new DatabaseSync(env.OPENCODE_DB);
  db.exec(
    'CREATE TABLE message (session_id TEXT,id TEXT,time_created INTEGER,data TEXT); CREATE TABLE part(session_id TEXT,id TEXT,message_id TEXT,time_created INTEGER,data TEXT);',
  );
  db.prepare('INSERT INTO message VALUES (?,?,?,?)').run('s', '1', 1, JSON.stringify(second.info));
  db.prepare('INSERT INTO part VALUES (?,?,?,?,?)').run(
    's',
    'a',
    '1',
    1,
    JSON.stringify(second.parts[0]),
  );
  db.close();
  const bytes = readFileSync(env.OPENCODE_DB);
  const raw = run('--json');
  assert.deepEqual(bytes, readFileSync(env.OPENCODE_DB));
  assert.equal(JSON.parse(raw).totals.total, 218);
  assert.equal(JSON.parse(raw).totals.errors, 1);
  assert(!raw.includes('private'));
  assert(!raw.includes('npm test'));
  const html = run('--html');
  assert(html.includes('window.initialRows=['));
  assert(!html.includes('src="engine.js"'));
  assert(!html.includes('src="ui.js"'));
});
test('Manual paths and all sessions', (t) => {
  const { base, run } = setup(t);
  for (const n of [10, 50]) writeFileSync(join(base, n + '.jsonl'), JSON.stringify(usage(n)));
  assert.equal(JSON.parse(run('--all', '--json', base)).totals.total, 64);
});
test('Write an offline dashboard without overwriting an existing file', (t) => {
  const { base, run } = setup(t);
  const src = join(base, 'example.jsonl'),
    dest = join(base, 'report.html');
  writeFileSync(src, JSON.stringify(usage(50)));
  run('--html', '--out', dest, src);
  assert(readFileSync(dest, 'utf8').includes('window.initialRows=['));
  assert.throws(() => run('--html', '--out', dest, src), /EEXIST/);
});

test('The browser uses the CLI parser verbatim', () => {
  assert(readFileSync(new URL('./index.html', import.meta.url), 'utf8').includes(
    readFileSync(new URL('./engine.js', import.meta.url), 'utf8')));
});

test('OpenCode prices distinguish zero from missing and preserve the ledger', () => {
  for (const cost of [0, 0.12, undefined]) {
    const r = analyze({messages: [{info: {role: 'assistant', id: 'a', modelID: 'unknown-model',
      tokens: {input: 300, cache: {read: 50, write: 20}, output: 30}, cost}, parts: []}]});
    const bill = engine.ledger([r]);
    assert.equal(r.total, 400);
    assert.equal(r.unpriced, cost === undefined ? 400 : 0);
    assert.equal(r.unsplit, cost ?? 0);
    assert(Math.abs(bill.reduce((sum, row) => sum + row.tokens, 0) - 400) < 1e-6);
    assert(Math.abs(bill.reduce((sum, row) => sum + row.cost, 0) - (cost ?? 0)) < 1e-6);
  }
});

test('CLI reports omit prompt text, raw commands and paths', t => {
  const {base, run} = setup(t);
  const file = join(base, 'local.jsonl');
  writeFileSync(file, [
    {type:'event_msg', payload:{type:'user_message', message:'PRIVATE_REQUEST'}},
    {type:'response_item', payload:{type:'function_call', name:'exec_command', arguments:'{"cmd":"cat PRIVATE_PATH"}'}},
    usage(55),
  ].map(row => JSON.stringify(row)).join('\n'));
  for (const mode of ['--json','--html']) {
    const result = run(mode, file);
    assert(!result.includes('PRIVATE_REQUEST') && !result.includes('PRIVATE_PATH'));
  }
});
