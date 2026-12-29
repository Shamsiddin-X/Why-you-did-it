const { analyze, summarize } = WhyReceipt;
const $ = (id) => document.getElementById(id),
  fmt = (n) => n.toLocaleString('en-US');
const colors = ['#513bef', '#44b396', '#f2aa46', '#91a3f9'];
const labels = ['Fresh input', 'Cache reads', 'Cache writes', 'Output'];
const actions = ['Read / search', 'Edit / write', 'Test commands', 'Other shell', 'Other tools'];
let logs = [],
  sample = false,
  receipt,
  version = 0;
function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function line(parent, title, value, color) {
  const row = element('div'),
    name = element('span');
  row.className = 'row';
  if (color) {
    const dot = element('i');
    dot.className = 'dot';
    dot.style.background = color;
    name.append(dot);
  }
  name.append(title);
  row.append(name, element('b', value));
  parent.append(row);
}
function chart(rows) {
  const events = rows.flatMap((r) => r.events);
  $('chart').replaceChildren();
  $('axis').replaceChildren();
  $('peak').textContent = '';
  if (!events.length) {
    $('chart').append(element('span', 'No usage records'));
    return;
  }
  const timed = events.every((e) => e.time);
  let start = Infinity,
    end = -Infinity;
  const points = events.map((e, i) => {
    const x = timed ? Date.parse(e.time) : i;
    start = Math.min(start, x);
    end = Math.max(end, x);
    return x;
  });
  const count = start === end ? 1 : Math.min(events.length, 36);
  const bins = Array(count).fill(0);
  points.forEach(
    (x, i) =>
      (bins[Math.min(count - 1, Math.floor((count * (x - start)) / (end - start || 1)))] +=
        events[i].total),
  );
  const max = Math.max(...bins);
  const label = (x) =>
    timed
      ? new Date(x).toISOString().slice(5, 16).replace('T', ' ') + ' UTC'
      : 'Record ' + (Math.floor(x) + 1);
  bins.forEach((n, i) => {
    const bar = element('i');
    bar.style.height = n ? Math.max(2, (n / max) * 100) + '%' : '0';
    if (n === max) bar.className = 'peak';
    bar.title = label(start + (i * (end - start)) / count) + ' · ' + fmt(n) + ' tokens';
    $('chart').append(bar);
  });
  $('axis').append(element('span', label(start)), element('span', label(end)));
  $('peak').textContent =
    'Peak ' +
    fmt(max) +
    ' tokens per ' +
    (timed ? 'time interval.' : 'group of records. Timestamps incomplete.');
  $('chart').setAttribute('aria-label', $('peak').textContent);
}
function render() {
  const i = Number($('scope').value),
    rows = i < 0 ? logs : [logs[i]],
    m = summarize(rows);
  receipt = { sample, logs: rows, totals: m };
  const tokens = m.records ? fmt(m.total) : 'N/A';
  $('total').textContent = $('sum').textContent = tokens;
  $('calls').textContent = fmt(m.calls);
  $('repeat').textContent = fmt(m.repeats);
  $('stamp').textContent =
    (sample ? 'SAMPLE' : 'LOCAL') +
    ' / ' +
    (i < 0 ? logs.length + ' SESSIONS' : '#' + (i + 1) + ' ' + logs[i].source);
  for (const id of ['ticket', 'parts', 'bars', 'activity']) $(id).replaceChildren();
  WhyReceipt.keys.forEach((key, index) => {
    const value = m.records ? fmt(m[key]) : '—';
    line($('ticket'), labels[index], value);
    line($('parts'), labels[index], value, colors[index]);
    const segment = element('div');
    segment.style.width = (m[key] / (m.total || 1)) * 100 + '%';
    segment.style.background = colors[index];
    $('bars').append(segment);
  });
  const input = m.input + m.cached + m.write;
  $('cache').textContent = input
    ? Math.round((m.cached / input) * 100) + '% of input cached'
    : 'No input recorded';
  WhyReceipt.kinds.forEach((k, j) => line($('activity'), actions[j], fmt(m.tools[k])));
  line($('activity'), 'Repeat reads', fmt(m.repeats));
  line($('activity'), 'Tool errors', fmt(m.errors));
  chart(rows);
}
function show(rows, isSample = false) {
  logs = rows;
  sample = isSample;
  $('status').textContent =
    (sample ? 'SAMPLE DATA' : 'LOCAL DATA') +
    '  /  ' +
    rows.length +
    ' sessions · ' +
    rows.filter((r) => !r.records).length +
    ' without usage · ' +
    summarize(rows).invalid +
    ' invalid records';
  $('clients').replaceChildren();
  for (const source of new Set(rows.map((r) => r.source))) {
    const group = rows.filter((r) => r.source === source);
    const { total, calls, errors, records } = summarize(group);
    line(
      $('clients'),
      source + ' × ' + group.length,
      (records ? fmt(total) + ' tokens' : 'N/A') + ' · ' + calls + ' calls · ' + errors + ' errors',
    );
  }
  $('scope').replaceChildren(new Option('All sessions', '-1'));
  $('logs').replaceChildren();
  rows.forEach((r, i) => {
    const id = '#' + (i + 1) + ' ' + r.source;
    $('scope').add(new Option(id, i));
    const d = element('details'),
      s = element(
        'summary',
        id +
          '  ·  ' +
          (r.records ? fmt(r.total) + ' tokens' : 'usage unavailable') +
          '  ·  ' +
          r.errors +
          ' errors',
      );
    d.append(s);
    const turns = new Map();
    for (const e of r.events) turns.set(e.turn, (turns.get(e.turn) || 0) + e.total);
    for (const [turn, n] of turns) line(d, turn ? 'Turn ' + turn : 'Unassigned', fmt(n));
    d.append(
      element(
        'p',
        r.repeats +
          ' repeated reads · ' +
          r.invalid +
          ' invalid records. Turns group usage by the preceding user message.',
      ),
    );
    const focus = element('button', 'View this receipt');
    focus.onclick = () => {
      $('scope').value = i;
      render();
      $('scope').scrollIntoView({ block: 'center' });
    };
    d.append(focus);
    $('logs').append(d);
  });
  render();
}
function demo() {
  version++;
  const rows = ['Codex', 'Claude Code', 'OpenCode'].map((source, i) => {
    const events = [2, 5, 3, 1, 7, 6, 4, 2, 3, 2, 5, 9].map((v, j) => ({
      time: new Date(Date.UTC(2026, 0, 1, 9, j * 3 + i)).toISOString(),
      turn: 1 + Math.floor(j / 4),
      total: v * (100 + i * 37),
    }));
    const total = events.reduce((s, e) => s + e.total, 0);
    return {
      source,
      events,
      total,
      records: events.length,
      turns: 3,
      input: total - 3100,
      cached: 2000,
      write: i ? 400 : 0,
      output: i ? 700 : 1100,
      errors: i,
      repeats: i + 1,
      invalid: 0,
      tools: { read: 8 + i, edit: 4, test: 3, shell: 2, other: i },
    };
  });
  show(rows, true);
}
async function openLogs(files) {
  if (!files.length) return;
  const id = ++version,
    rows = [];
  $('status').textContent = 'Reading local files…';
  try {
    for (const file of files) {
      if (file.size > 64 * 1024 * 1024) throw Error('File exceeds 64 MiB.');
      if (!/\.(jsonl|ndjson|json)$/i.test(file.name))
        throw Error('Choose JSON or JSONL. Use the CLI for SQLite.');
      const body = await file.text();
      if (id !== version) return;
      rows.push(analyze(body));
    }
    if (rows.every((r) => r.source === 'Unknown')) throw Error('No supported session detected.');
    show(rows);
  } catch (e) {
    if (id === version) $('status').textContent = 'Previous report retained. ' + e.message;
  }
}
function save(blob, ext) {
  const a = element('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'why-you-did-it.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function png() {
  const canvas = element('canvas');
  canvas.width = 900;
  canvas.height = 1250;
  const ctx = canvas.getContext('2d');
  function text(s, x, y, font = '28px monospace', align = 'left', color = '#191d25') {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(s, x, y, align === 'center' ? 700 : 435);
  }
  ctx.fillStyle = '#513bef';
  ctx.fillRect(0, 0, 900, 1250);
  ctx.fillStyle = '#fff';
  ctx.fillRect(60, 60, 780, 1130);
  text('WHY YOU DID IT', 450, 155, 'bold 58px monospace', 'center');
  text($('stamp').textContent, 450, 208, '26px monospace', 'center', '#513bef');
  let y = 300;
  for (const id of ['ticket', 'activity']) {
    ctx.fillStyle = '#deddeb';
    ctx.fillRect(108, y - 52, 684, 2);
    for (const row of $(id).children) {
      text(row.firstChild.textContent, 110, y);
      text(row.lastChild.textContent, 790, y, 'bold 29px monospace', 'right');
      y += 51;
    }
    y += 43;
  }
  text('TOTAL TOKENS', 110, 999, 'bold 32px monospace');
  text($('sum').textContent, 790, 999, 'bold 35px monospace', 'right', '#513bef');
  text('github.com/Shamsiddin-X/Why-you-did-it', 450, 1120, '24px monospace', 'center');
  canvas.toBlob((blob) => save(blob, 'png'));
}
$('file').onchange = (e) => {
  openLogs([...e.target.files]);
  e.target.value = '';
};
$('demo').onclick = demo;
$('scope').onchange = render;
document.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add('drag');
};
document.ondragleave = () => document.body.classList.remove('drag');
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove('drag');
  openLogs([...e.dataTransfer.files]);
};
$('save').onclick = () =>
  save(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }), 'json');
$('png').onclick = png;
if (window.initialRows) show(window.initialRows);
else demo();
