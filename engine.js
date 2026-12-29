// The same parser runs in the browser and in Node. No filesystem or network access.
const WhyReceipt = (() => {
  const number = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
  const keys = ['input', 'cached', 'write', 'output'];
  const kinds = ['read', 'edit', 'test', 'shell', 'other'];
  const iso = (value) => {
    if (!value) return null;
    const ms = new Date(value).getTime();
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };
  function analyze(raw) {
    const r = {
      source: 'Unknown',
      input: 0,
      cached: 0,
      write: 0,
      output: 0,
      records: 0,
      invalid: 0,
      errors: 0,
      repeats: 0,
      tools: Object.fromEntries(kinds.map((k) => [k, 0])),
      events: [],
      turns: 0,
    };
    const seen = new Map(),
      calls = new Set(),
      failed = new Set(),
      reads = new Set();
    let last = [0, 0, 0, 0],
      turn = 0;
    function action(name, args, id) {
      if (id && calls.has(id)) return;
      if (id) calls.add(id);
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      const cmd = typeof args?.command === 'string' ? args.command.trim() : '';
      let kind = 'other';
      if (/^(Read|read_file|Glob|Grep|ListFiles|list)$/i.test(name)) kind = 'read';
      else if (/^(Edit|Write|MultiEdit|apply_patch|write_file|NotebookEdit)$/i.test(name))
        kind = 'edit';
      else if (/^(Bash|shell|shell_command|exec_command)$/i.test(name)) {
        if (
          /^(npm (run )?test|pytest|python3? -m pytest|cargo test|go test|node --test|vitest|pnpm test|bun test)\b/.test(
            cmd,
          )
        )
          kind = 'test';
        else if (
          /^(cat|head|tail|rg|grep|ls|git (status|diff|show))\b/.test(cmd) &&
          !/[;&|>]/.test(cmd)
        )
          kind = 'read';
        else kind = 'shell';
      }
      r.tools[kind]++;
      if (kind === 'read') {
        const key = JSON.stringify([name, args]);
        if (reads.has(key)) r.repeats++;
        reads.add(key);
      } else if (kind === 'edit' || kind === 'shell') reads.clear();
    }
    function error(id) {
      if (!id || !failed.has(id)) r.errors++;
      if (id) failed.add(id);
    }
    function record(id, ts, counts) {
      const nums = counts.map(number);
      if (!nums.some(Boolean)) return;
      const existing = seen.get(id);
      seen.set(id || Symbol(), {
        time: iso(ts) || existing?.time || null,
        turn: existing?.turn ?? turn,
        counts: nums,
      });
    }
    function parse(e) {
      if (!e || typeof e !== 'object') {
        r.invalid++;
        return;
      }
      const p = e.payload || {},
        m = e.message || {},
        info = e.info ?? e;
      if (Array.isArray(e.messages)) {
        for (const msg of e.messages) parse(msg);
        return;
      }
      if (info.role && ('parts' in e || info.tokens)) {
        r.source = 'OpenCode';
        if (info.role === 'user') {
          turn++;
          return;
        }
        const t = info.tokens;
        if (t)
          record(info.id, info.time?.completed || info.time?.created, [
            t.input,
            t.cache?.read,
            t.cache?.write,
            number(t.output) + number(t.reasoning),
          ]);
        for (const part of Array.isArray(e.parts) ? e.parts : []) {
          if (part?.type !== 'tool') continue;
          action(part.tool, part.state?.input, part.callID);
          if (part.state?.status === 'error') error(part.callID);
        }
        return;
      }
      if (e.type === 'session_meta' || e.type === 'response_item' || e.type === 'event_msg')
        r.source = 'Codex';
      if (e.type === 'event_msg') {
        if (p.type === 'user_message') turn++;
        if (p.type === 'context_compacted') reads.clear();
        const t = p.info?.total_token_usage;
        if (p.type === 'token_count' && t) {
          const cache = Math.min(number(t.cached_input_tokens), number(t.input_tokens));
          const now = [number(t.input_tokens) - cache, cache, 0, number(t.output_tokens)];
          if (now[0] + now[1] + now[3] <= last[0] + last[1] + last[3]) return;
          const delta = now.map((n, i) => n - last[i]);
          if (delta.some((n) => n < 0)) {
            r.invalid++;
            return;
          }
          record(null, e.timestamp, delta);
          last = now;
        }
      }
      if (e.type === 'response_item') {
        if (['function_call', 'custom_tool_call'].includes(p.type))
          action(p.name, p.arguments || p.input, p.call_id);
        if (
          /^(function_call_output|custom_tool_call_output)$/.test(p.type) &&
          typeof p.output === 'string' &&
          /(?:Process exited with code |Exit code: )-?[1-9]\d*\b|"exit_code"\s*:\s*-?[1-9]/.test(
            p.output.slice(0, 400),
          )
        )
          error(p.call_id);
      }
      if (e.type === 'assistant' || e.type === 'user') {
        if (m.role || m.usage) r.source = 'Claude Code';
        const blocks = Array.isArray(m.content) ? m.content : [];
        if (e.type === 'user' && !blocks.some((c) => c?.type === 'tool_result')) turn++;
        if (e.type === 'assistant' && m.usage) {
          const u = m.usage;
          record(m.id || e.uuid, e.timestamp, [
            u.input_tokens,
            u.cache_read_input_tokens,
            u.cache_creation_input_tokens,
            u.output_tokens,
          ]);
        }
        for (const c of blocks) {
          if (c?.type === 'tool_use') action(c.name, c.input, c.id);
          if (c?.type === 'tool_result' && c.is_error === true) error(c.tool_use_id);
        }
      }
    }
    if (typeof raw === 'string') {
      raw = raw.trim();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {}
      if (data !== undefined) raw = data;
      else
        for (const line of raw.split(/\r?\n/)) {
          if (!line.trim()) continue;
          try {
            parse(JSON.parse(line));
          } catch {
            r.invalid++;
          }
        }
    }
    if (typeof raw !== 'string') for (const e of Array.isArray(raw) ? raw : [raw]) parse(e);
    for (const { time, turn, counts } of seen.values()) {
      keys.forEach((key, i) => (r[key] += counts[i]));
      const total = counts.reduce((a, b) => a + b, 0);
      r.events.push({ time, turn, total });
      r.records++;
    }
    r.turns = turn;
    r.total = keys.reduce((sum, k) => sum + r[k], 0);
    return r;
  }
  function summarize(rows) {
    const sum = (fn) => rows.reduce((a, b) => a + fn(b), 0);
    const metrics = Object.fromEntries(
      [...keys, 'total', 'errors', 'repeats', 'invalid', 'records'].map((k) => [
        k,
        sum((r) => r[k]),
      ]),
    );
    const tools = Object.fromEntries(kinds.map((k) => [k, sum((r) => r.tools[k])]));
    const calls = Object.values(tools).reduce((a, b) => a + b, 0);
    return { ...metrics, tools, calls };
  }
  return { analyze, summarize, keys, kinds };
})();
if (typeof module !== 'undefined') module.exports = WhyReceipt;
