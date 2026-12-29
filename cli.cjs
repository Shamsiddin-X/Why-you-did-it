#!/usr/bin/env node
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { analyze, summarize } = require('./engine.js');
const args = process.argv.slice(2),
  home = os.homedir(),
  env = process.env;
function find(root, out) {
  if (!fs.existsSync(root)) return;
  for (const f of fs.readdirSync(root, { withFileTypes: true })) {
    const file = path.join(root, f.name);
    if (f.isDirectory()) find(file, out);
    else if (f.isFile() && /\.jsonl$/i.test(f.name)) out.add(file);
  }
}
function database(file, all) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA query_only=ON; BEGIN');
    const ids = db
      .prepare(
        'SELECT session_id, MAX(time_created) AS stamp FROM message GROUP BY session_id ORDER BY stamp DESC' +
          (all ? '' : ' LIMIT 1'),
      )
      .all();
    const msgs = db.prepare(
      'SELECT id,data FROM message WHERE session_id=? ORDER BY time_created,id',
    );
    const parts = db.prepare(
      'SELECT message_id,data FROM part WHERE session_id=? ORDER BY time_created,id',
    );
    return ids.map(({ session_id }) => {
      const list = new Map();
      for (const p of parts.iterate(session_id)) {
        if (!list.has(p.message_id)) list.set(p.message_id, []);
        const part = JSON.parse(p.data);
        if (part.type === 'tool') list.get(p.message_id).push(part);
      }
      return analyze(
        msgs
          .all(session_id)
          .map((m) => ({ info: { ...JSON.parse(m.data), id: m.id }, parts: list.get(m.id) || [] })),
      );
    });
  } finally {
    db.close();
  }
}
function run() {
  if (args.includes('--help')) {
    console.log(
      'node cli.cjs [--all] [--json] [--html] [--out file] [session.jsonl | export.json | opencode.db | directory ...]\nWithout paths, reads the newest session per provider. --all includes history. --html prints an offline dashboard.',
    );
    return;
  }
  const dest = args.indexOf('--out');
  let output;
  if (dest >= 0) {
    output = args[dest + 1];
    if (!output || output.startsWith('--') || !(args.includes('--html') || args.includes('--json')))
      throw Error('Use --html or --json with --out FILE.');
    args.splice(dest, 2);
  }
  const emit = (data) =>
    output
      ? fs.writeFileSync(output, data, { flag: 'wx', mode: 0o600 })
      : process.stdout.write(data);
  const all = args.includes('--all'),
    files = new Set(),
    names = args.filter((x) => !x.startsWith('--'));
  if (args.some((x) => x.startsWith('--') && !['--all', '--json', '--html'].includes(x)))
    throw Error('Unknown option. Use --help.');
  if (names.length) {
    for (const name of names) {
      const file = path.resolve(name);
      if (fs.statSync(file).isDirectory()) find(file, files);
      else files.add(file);
    }
  } else {
    for (const root of [
      path.join(env.CODEX_HOME || path.join(home, '.codex'), 'sessions'),
      path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects'),
    ]) {
      const logs = new Set();
      find(root, logs);
      const selected = [...logs].sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
      for (const file of all ? selected : selected.slice(0, 1)) files.add(file);
    }
    const db =
      env.OPENCODE_DB ||
      path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'opencode', 'opencode.db');
    if (fs.existsSync(db)) files.add(db);
  }
  const rows = [];
  for (const file of files) {
    try {
      if (/\.(db|sqlite3?)$/i.test(file)) rows.push(...database(file, all));
      else {
        const row = analyze(fs.readFileSync(file, 'utf8'));
        if (row.source !== 'Unknown') rows.push(row);
        else console.error('Skipped an unrecognized log.');
      }
    } catch (e) {
      console.error('Unable to parse a source:', e.code || e.name);
      process.exitCode = 1;
    }
  }
  if (!rows.length)
    throw Error(
      'No supported sessions found. Pass a JSONL file, OpenCode JSON export or opencode.db.',
    );
  const totals = summarize(rows);
  if (args.includes('--html')) {
    const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
    const html = read('index.html')
      .replace(
        '<script src="engine.js"></script>',
        () => '<script>' + read('engine.js') + '</script>',
      )
      .replace(
        '<script src="ui.js"></script>',
        () =>
          '<script>window.initialRows=' +
          JSON.stringify(rows).replaceAll('<', '\\u003c') +
          ';</script><script>' +
          read('ui.js') +
          '</script>',
      );
    emit(html);
    return;
  }
  if (args.includes('--json')) {
    emit(JSON.stringify({ sample: false, logs: rows, totals }, null, 2));
    return;
  }
  console.log('WHY YOU DID IT   /   ' + rows.length + ' sessions');
  for (const [i, r] of rows.entries())
    console.log(
      '#' + (i + 1),
      r.source,
      r.records ? r.total + ' tokens' : 'usage unavailable',
      '·',
      r.repeats,
      'repeats ·',
      r.errors,
      'errors',
    );
  console.log(
    'Tokens:',
    totals.records ? totals.total : 'unavailable',
    '| fresh',
    totals.input,
    '| cached',
    totals.cached,
    '| cache writes',
    totals.write,
    '| output',
    totals.output,
  );
  console.log('Tools:', totals.tools);
  if (totals.invalid) console.warn(totals.invalid, 'malformed records');
}
try {
  run();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
