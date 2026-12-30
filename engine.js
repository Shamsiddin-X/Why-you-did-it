// The same parser runs in the browser and in Node. No filesystem or network access.
const WhyReceipt = (() => {
  const number = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
  const keys = ['input', 'cached', 'write', 'output'];
  const kinds = ['read', 'edit', 'test', 'shell', 'other'];

  /* ---------- API list prices, USD per million tokens ----------
     [input, cache read, 5 min cache write, 1 hour cache write, output]
     Standard speed. Update PRICED_ON whenever you touch a row. */
  const PRICED_ON = '30 Dec 2026';
  const RATES = {
    'claude-fable-5-2': [8, 0.2, 10, 16, 40],
    'claude-mythos-5-2': [8, 0.2, 10, 16, 40],
    'claude-fable-5-1': [10, 0.25, 12.5, 20, 50],
    'claude-mythos-5-1': [10, 0.25, 12.5, 20, 50],
    'claude-fable-5': [10, 1, 12.5, 20, 50],
    'claude-mythos-5': [10, 1, 12.5, 20, 50],
    'claude-opus-5-6': [4, 0.2, 5, 8, 20],
    'claude-opus-5-5': [4, 0.2, 5, 8, 20],
    'claude-opus-5': [5, 0.5, 6.25, 10, 25],
    'claude-opus-4-8': [5, 0.5, 6.25, 10, 25],
    'claude-opus-4-7': [5, 0.5, 6.25, 10, 25],
    'claude-opus-4-6': [5, 0.5, 6.25, 10, 25],
    'claude-opus-4-5': [5, 0.5, 6.25, 10, 25],
    'claude-opus-4-1': [15, 1.5, 18.75, 30, 75],
    'claude-opus-4': [15, 1.5, 18.75, 30, 75],
    'claude-sonnet-5-6': [2, 0.1, 2.5, 4, 10],
    'claude-sonnet-5-5': [2, 0.1, 2.5, 4, 10],
    'claude-sonnet-5': [2, 0.2, 2.5, 4, 10],
    'claude-sonnet-4-6': [3, 0.3, 3.75, 6, 15],
    'claude-sonnet-4-5': [3, 0.3, 3.75, 6, 15],
    'claude-sonnet-4': [3, 0.3, 3.75, 6, 15],
    'claude-haiku-5-5': [0.1, 0.01, 0.125, 0.2, 0.5],
    'claude-haiku-4-5': [1, 0.1, 1.25, 2, 5],
    'gpt-6.3-astra': [8, 0.4, 10, 20, 40],
    'gpt-6.2-astra': [8, 0.4, 10, 20, 40],
    'gpt-6-astra': [10, 1, 12.5, 25, 50],
    'gpt-6.2-sol': [2, 0.1, 2.5, 5, 10],
    'gpt-6.1-sol': [2, 0.1, 2.5, 5, 10],
    'gpt-6-sol': [2, 0.2, 2.5, 5, 10],
    'gpt-6.1-terra': [1, 0.05, 1.25, 2.5, 5],
    'gpt-6-luna': [0.1, 0.01, 0.125, 0.25, 0.5],
    'gpt-5.6-sol': [5, 0.5, 6.25, 12.5, 30],
    'gpt-5.6-terra': [2, 0.2, 2.5, 5, 12],
    'gpt-5.6-luna': [0.2, 0.02, 0.25, 0.5, 1.2],
    'gpt-5.5': [5, 0.5, 5, 5, 30],
    'gpt-5.4': [2.5, 0.25, 2.5, 2.5, 15],
    'gpt-5.4-mini': [0.75, 0.075, 0.75, 0.75, 4.5],
    'gpt-5.4-nano': [0.2, 0.02, 0.2, 0.2, 1.25],
    'gpt-5.3-codex': [1.75, 0.175, 1.75, 1.75, 14],
    'gpt-5.2-codex': [1.75, 0.175, 1.75, 1.75, 14],
    'gpt-5.2': [1.75, 0.175, 1.75, 1.75, 14],
    'gpt-5.1-codex-max': [1.25, 0.125, 1.25, 1.25, 10],
    'gpt-5.1-codex': [1.25, 0.125, 1.25, 1.25, 10],
    'gpt-5.1-codex-mini': [0.25, 0.025, 0.25, 0.25, 2],
    'gpt-5.1': [1.25, 0.125, 1.25, 1.25, 10],
    'gpt-5-codex': [1.25, 0.125, 1.25, 1.25, 10],
    'gpt-5': [1.25, 0.125, 1.25, 1.25, 10],
    'gpt-5-mini': [0.25, 0.025, 0.25, 0.25, 2],
    'gpt-5-nano': [0.05, 0.005, 0.05, 0.05, 0.4],
  };
  // Prompts over the limit cost more: [limit, input multiplier, output multiplier].
  const longRule = (key) =>
    key === 'claude-haiku-5-5'
      ? [100000, 5, 5]
      : /^gpt-(6|5\.[56]|5\.4$)/.test(key)
        ? [272000, 2, 1.5]
        : null;
  // "us.anthropic.claude-opus-5-6-20261221-v1:0" and "claude-opus-5.6" are the same model.
  function modelKey(raw) {
    if (typeof raw !== 'string' || !raw || raw[0] === '<') return null;
    let k = raw.toLowerCase().trim().replace(/\[.*\]$/, '').replace(/^.*\//, '');
    const claude = k.match(/claude-.*$/);
    if (claude) k = claude[0].replace(/-v\d+(:\d+)?$/, '').replace(/\./g, '-');
    return k.replace(/[@-]20\d\d-?\d\d-?\d\d$/, '').replace(/-latest$/, '').slice(0, 60);
  }
  function modelName(key) {
    if (!key) return 'Unnamed model';
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    if (key.startsWith('claude-'))
      return key.split('-').map(cap).join(' ').replace(/(\d+) (\d+)$/, '$1.$2');
    if (key.startsWith('gpt-')) {
      const [, version, ...rest] = key.split('-');
      return ['GPT-' + version, ...rest.map(cap)].join(' ');
    }
    return key;
  }
  // Dollars for [fresh input, cache reads, cache writes, output], or null for an unknown model.
  function price(key, counts, hourWrites = 0) {
    const rate = Object.hasOwn(RATES,key) ? RATES[key] : null;
    if (!rate) return null;
    const [fresh, cached, write, output] = counts,
      hour = Math.min(hourWrites, write),
      long = longRule(key),
      over = long && fresh + cached + write > long[0],
      a = over ? long[1] : 1,
      b = over ? long[2] : 1;
    return [
      fresh * rate[0] * a,
      cached * rate[1] * a,
      ((write - hour) * rate[2] + hour * rate[3]) * a,
      output * rate[4] * b,
    ].map((n) => n / 1e6);
  }
  // Grades how the run went. It has no idea whether the code is any good.
  function grade(m) {
    const clamp = (n) => Math.max(0, Math.min(1, n)),
      input = m.input + m.cached + m.write,
      { read, edit, test } = m.tools;
    const parts = {
      cache: { weight: 25, score: input ? clamp(m.cached / input / 0.9) : null },
      reads: { weight: 30, score: read ? clamp(1 - (2 * m.repeats) / read) : null },
      errors: { weight: 30, score: m.calls ? clamp(1 - (4 * m.errors) / m.calls) : null },
      tests: { weight: 15, score: edit ? clamp((4 * test) / edit) : null },
    };
    const used = Object.values(parts).filter((p) => p.score !== null),
      weight = used.reduce((s, p) => s + p.weight, 0);
    const score = m.calls && weight ? Math.round((100 * used.reduce((s, p) => s + p.weight * p.score, 0)) / weight) : null;
    const letter =
      score === null ? '?' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
    return { letter, score, parts };
  }
  const iso = (value) => {
    if (!value) return null;
    const ms = new Date(value).getTime();
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };
  /* ---------- reading one log ----------
     A "step" is one model call. It takes in results of earlier actions and puts out new ones,
     so its tokens can be shared between them. Totals are exact, shares are estimates. */
  const asTokens = (chars) => Math.ceil(chars / 4);
  const clip = (s, n) => {
    s = String(s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  };
  const sizeOf = (v) => {
    if (typeof v === 'string') return asTokens(v.length);
    if (Array.isArray(v)) return v.reduce((s, x) => s + (x?.type === 'image' ? 1500 : sizeOf(x?.text ?? x?.content ?? '')), 0);
    return v && typeof v === 'object' ? asTokens(JSON.stringify(v).length) : 0;
  };
  const shortPath = (p) => p.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
  const TEST = /^(npm (run )?test|npx (vitest|jest|playwright)|yarn test|pytest|python3? -m pytest|cargo test|go test|node --test|vitest|jest|pnpm (run )?test|bun test|make test)\b/;
  const BUILD = /^((npm|pnpm|yarn|bun) (run )?(build|lint|typecheck|check)|(npx )?(tsc|eslint)|cargo (build|check|clippy)|go (build|vet)|make|\.\/gradlew|gradle|mvn|dotnet build|swift build|cmake --build)\b/;
  const LOOK = /^(cat|head|tail|nl|sed -n|rg|grep|ls|find|tree|wc|git (status|diff|show|log))\b/;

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
      asks: [],
      acts: [],
      ledger: {},
      cwd: '',
      hidden: false,
    };
    // Keep raw text, paths and per-tool details out of JSON serialization.
    for (const key of ['acts','asks','ledger','cwd','hidden'])
      Object.defineProperty(r, key, { enumerable: false });
    const steps = new Map(),
      calls = new Map(),
      lanes = new Map(), // a sub-agent inside the same log keeps its own memory
      code = new Map(), // file -> line -> the edit that wrote it
      alive = new Map(); // line -> how many files hold it
    let last = [0, 0, 0, 0],
      lastReason = 0,
      turn = 0,
      model = null; // Codex names the model once per turn
    const laneFor = (key = 'main') => {
      if (!lanes.has(key))
        lanes.set(key, { pending: [], cur: null, prev: null, reads: new Map(), dirty: new Set(), fails: new Map(), fixing: null });
      return lanes.get(key);
    };
    const full = (p) => (/^([\\/]|[a-z]:)/i.test(p) || !r.cwd ? p : r.cwd.replace(/[\\/]$/, '') + '/' + p.replace(/^\.\//, ''));

    function open(l, id) {
      let st = id && steps.get(id);
      if (!st && !id) st = l.cur;
      if (!st) {
        st = { lane: l, turn, calls: [], text: 0, think: 0, said: '', inputs: l.pending, counts: null };
        l.pending = [];
        steps.set(id || Symbol(), st);
      }
      return (l.cur = st);
    }
    function speak(st, words) {
      if (typeof words !== 'string' || !words.trim()) return;
      st.text += asTokens(words.length);
      st.said = words;
    }
    function action(l, st, name, args, id) {
      if (id && calls.has(id)) return;
      let text = '';
      if (typeof args === 'string') {
        text = args;
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      if (!args || typeof args !== 'object') args = {};
      name = String(name || 'tool');
      let cmd = args.command ?? args.cmd ?? '';
      if (Array.isArray(cmd)) cmd = cmd.at(-1);
      cmd = typeof cmd === 'string' ? cmd.trim().replace(/^cd [^&;]+&&\s*/, '') : '';
      const patch = [text, cmd, args.input, args.patch, args.patchText].find((s) => typeof s === 'string' && /^\*\*\* (Update|Add|Delete) File: /m.test(s));
      let path = [args.file_path, args.filePath, args.path, args.notebook_path].find((s) => typeof s === 'string') || '';
      let kind = 'other',
        cat = 'run',
        label = name;
      if (patch || /^(Edit|Write|MultiEdit|apply_patch|write_file|NotebookEdit|str_replace_editor)$/i.test(name)) {
        kind = 'edit';
        path ||= patch?.match(/^\*\*\* \w+ File: (.+)$/m)?.[1].trim() || '';
        label = 'Edit ' + (path ? shortPath(path) : 'a file');
      } else if (/^(Read|read_file|Glob|Grep|ListFiles|list|view)$/i.test(name)) {
        kind = 'read';
        const query = typeof args.pattern === 'string' ? args.pattern : '';
        label = query ? 'Search for ' + clip(query, 50) : 'Read ' + (path ? shortPath(path) : 'files');
        if (query) path = '';
      } else if (/^(Bash|shell|shell_command|exec_command|local_shell)$/i.test(name)) {
        label = clip(cmd, 80) || 'Shell command';
        const plain = cmd.replace(/\s*\|\s*(head|tail|wc|sort|grep|sed -n)\b[^|;&>]*/g, '').replace(/2>(&1|\/dev\/null)/g, '');
        if (TEST.test(cmd)) kind = 'test';
        else if (LOOK.test(cmd) && !/[;&|>]/.test(plain)) {
          kind = 'read';
          if (/^(cat|head|tail|nl|sed -n)\b/.test(cmd)) path = plain.trim().split(/\s+/).at(-1).replace(/['"]/g, '');
        } else kind = 'shell';
      } else if (/^(TodoWrite|update_plan|ExitPlanMode|todowrite)$/i.test(name)) {
        cat = 'think';
        label = 'Update the plan';
      }
      if (path) path = full(path);
      const sig = JSON.stringify([kind === 'read' || cmd ? cmd || name : name, cmd ? '' : args]),
        check = kind === 'test' || (kind === 'shell' && BUILD.test(cmd));
      const act = {
        kind, label, path, check, turn,
        nth: 1,
        size: Math.max(1, asTokens(text.length || JSON.stringify(args).length)),
        out: 0, tokens: 0, cost: 0, wrote: 0, scrapped: 0,
        failed: false,
        // The agent's own words beat any guess of ours.
        said: clip((typeof args.description === 'string' && args.description) || (st.calls.length ? '' : st.said) || '', 200),
        time: null,
      };
      r.tools[kind]++;
      if (kind === 'read') {
        const before = l.reads.get(sig);
        if (before) {
          cat = 'again';
          act.nth = before.nth + 1;
          r.repeats++;
        } else if (path && l.dirty.has(path)) cat = 'recheck';
        else cat = l.fixing ? 'fix' : 'read';
        l.dirty.delete(path);
        l.reads.set(sig, act);
      } else if (kind === 'edit') {
        if (!id) l.reads.clear(); // No result can be paired to confirm which files changed.
        cat = l.fixing ? 'fix' : 'write';
      }
      else if (cmd) {
        const before = l.fails.get(sig);
        if (before) {
          cat = 'retry';
          act.nth = before.nth + 1;
        } else cat = check ? 'check' : 'run';
        if (kind === 'shell' && !check) l.reads.clear(); // it may have changed any file
      }
      act.cat = cat;
      Object.defineProperty(act, 'work', { value: { l, sig, args, patch, cmd }, enumerable: false, writable: true });
      if (id) calls.set(id, act);
      st.calls.push(act);
      r.acts.push(act);
      return act;
    }

    // Follows each line the agent writes, to see whether it survives.
    const tidy = (s) => (typeof s === 'string' ? s.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 3) : []);
    function change(act, path, minus, plus, whole) {
      if (!code.has(path)) code.set(path, new Map());
      const file = code.get(path),
        keep = new Set(plus);
      for (const x of whole ? [...file.keys()] : minus) {
        if (keep.has(x) || !file.has(x)) continue;
        const by = file.get(x);
        file.delete(x);
        alive.set(x, alive.get(x) - 1);
        if (!alive.get(x)) by.scrapped++; // still in another file means it was moved
      }
      const old = new Set(minus);
      for (const x of keep) {
        if (old.has(x) || file.has(x)) continue;
        file.set(x, act);
        alive.set(x, (alive.get(x) || 0) + 1);
        act.wrote++;
      }
    }
    function applied(act) {
      const { l, args, patch, cmd } = act.work;
      if (act.kind === 'edit') {
        l.fails.clear();
        const touched = [];
        if (patch) {
          for (const part of patch.split(/^\*\*\* (?=(?:Update|Add|Delete) File: )/m).slice(1)) {
            const [, verb, p] = part.match(/^(\w+) File: (.+)/),
              body = part.split(/\r?\n/).slice(1),
              pick = (c) => body.filter((x) => x[0] === c).map((x) => x.slice(1)).join('\n');
            touched.push(full(p.trim()));
            change(act, touched.at(-1), tidy(pick('-')), tidy(pick('+')), verb === 'Delete');
          }
        } else if (act.path) {
          touched.push(act.path);
          if (typeof args.content === 'string') change(act, act.path, [], tidy(args.content), true);
          else
            for (const e of Array.isArray(args.edits) ? args.edits : [args])
              change(act, act.path, tidy(e.old_string ?? e.oldString), tidy(e.new_string ?? e.newString), false);
        }
        act.files = touched;
        for (const p of touched) l.dirty.add(p);
        for (const [k, a] of l.reads) if (!a.path || !touched.length || touched.includes(a.path)) l.reads.delete(k);
      } else if (/^(rm|git (checkout|restore))\b/.test(cmd))
        for (const [p] of code) if (cmd.split(/\s+/).some((w) => w.length > 2 && p === full(w))) change(act, p, [], [], true);
    }
    function result(l, id, output, bad) {
      const act = calls.get(id);
      if (!act) {
        l.pending.push({ cat: 'setup', size: sizeOf(output) });
        if (bad) r.errors++;
        return;
      }
      if (act.done) return;
      act.done = true;
      act.out = sizeOf(output);
      l.pending.push({ act, size: act.out });
      const { sig, cmd } = act.work;
      if (bad) {
        r.errors++;
        act.failed = true;
        if (cmd && act.kind !== 'read') l.fails.set(sig, act);
        if (act.kind !== 'read') l.fixing ||= { sig, path: act.path, check: act.check };
      } else {
        l.fails.delete(sig);
        const f = l.fixing;
        if (f && (f.sig === sig || act.check || (!f.check && f.path && f.path === act.path))) l.fixing = null;
        applied(act);
      }
    }
    function record(st, ts, counts, name, extra = {}) {
      const nums = counts.map(number);
      if (!nums.some(Boolean)) return;
      st.time = iso(ts) || st.time || null;
      st.counts = nums;
      st.model = modelKey(name);
      st.hour = number(extra.hour);
      st.priced = Number.isFinite(extra.said) && extra.said >= 0 ? extra.said : null;
      st.reason = extra.reason == null ? null : number(extra.reason);
    }
    function asked(l, words) {
      turn++;
      l.fixing = null;
      if (typeof words !== 'string') return;
      l.pending.push({ cat: 'setup', size: asTokens(words.length) });
      const clean = words.replace(/<([\w-]+)[^>]*>[\s\S]*?<\/\1>/g, ' ').trim();
      if (clean && clean[0] !== '<' && !/^(Caveat:|\[Request interrupted)/.test(clean)) r.asks.push({ turn, text: clip(clean, 280) });
    }
    const joined = (list) => (Array.isArray(list) ? list.filter((c) => typeof c?.text === 'string').map((c) => c.text).join('\n') : list);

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
        const l = laneFor(),
          parts = Array.isArray(e.parts) ? e.parts : [];
        r.source = 'OpenCode';
        r.cwd ||= info.path?.cwd || '';
        if (info.role === 'user') return asked(l, joined(parts));
        const st = open(l, info.id || Symbol()),
          t = info.tokens;
        if (t)
          record(
            st,
            info.time?.completed || info.time?.created,
            [t.input, t.cache?.read, t.cache?.write, number(t.output) + number(t.reasoning)],
            info.modelID || info.model?.modelID,
            { said: info.cost, reason: t.reasoning },
          );
        for (const part of parts) {
          if (part?.type === 'text') speak(st, part.text);
          if (part?.type !== 'tool') continue;
          action(l, st, part.tool, part.state?.input, part.callID);
          if (part.callID) result(l, part.callID, part.state?.output ?? part.state?.error ?? '', part.state?.status === 'error');
        }
        return;
      }
      if (['session_meta', 'response_item', 'event_msg', 'turn_context'].includes(e.type)) {
        const l = laneFor();
        r.source = 'Codex';
        if (typeof p.cwd === 'string') r.cwd ||= p.cwd;
        if (e.type === 'turn_context') model = p.model || model;
        if (e.type === 'event_msg') {
          if (p.type === 'user_message') asked(l, p.message);
          if (p.type === 'context_compacted') l.reads.clear();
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
            const reason = 'reasoning_output_tokens' in t ? Math.max(0, number(t.reasoning_output_tokens) - lastReason) : null;
            record(open(l), e.timestamp, delta, model, { reason });
            l.cur = null;
            last = now;
            lastReason = number(t.reasoning_output_tokens);
          }
        }
        if (e.type === 'response_item') {
          if (p.type === 'reasoning') {
            const words = joined(p.summary);
            if (typeof words === 'string' && words) open(l).said = words.replace(/\*\*/g, '');
          }
          if (p.type === 'message' && p.role === 'assistant') speak(open(l), joined(p.content));
          if (p.type === 'function_call' || p.type === 'custom_tool_call') action(l, open(l), p.name, p.arguments || p.input, p.call_id);
          if (/^(function_call_output|custom_tool_call_output)$/.test(p.type))
            result(
              l,
              p.call_id,
              p.output,
              /(?:Process exited with code |Exit code: )-?[1-9]\d*\b|"exit_code"\s*:\s*-?[1-9]/.test((typeof p.output === 'string' ? p.output : JSON.stringify(p.output) || '').slice(0, 400)),
            );
        }
        return;
      }
      if (e.type === 'assistant' || e.type === 'user') {
        const l = laneFor(e.isSidechain ? 'side ' + (e.agentId || '') : 'main');
        if (m.role || m.usage) r.source = 'Claude Code';
        if (typeof e.cwd === 'string') r.cwd ||= e.cwd;
        const blocks = Array.isArray(m.content) ? m.content : [];
        if (e.type === 'user') {
          if (e.isMeta) l.pending.push({ cat: 'setup', size: sizeOf(m.content) });
          else if (!blocks.some((c) => c?.type === 'tool_result')) {
            if (e.isSidechain || e.isCompactSummary) l.pending.push({ cat: 'setup', size: sizeOf(m.content) });
            else asked(l, joined(m.content));
          }
          for (const c of blocks) if (c?.type === 'tool_result') result(l, c.tool_use_id, c.content, c.is_error === true);
          return;
        }
        const st = open(l, m.id || e.uuid || Symbol());
        for (const c of blocks) {
          if (c?.type === 'text') speak(st, c.text);
          if (c?.type === 'thinking' || c?.type === 'redacted_thinking') {
            if (c.thinking) st.think += asTokens(c.thinking.length);
            else r.hidden = true;
          }
          if (c?.type === 'tool_use') action(l, st, c.name, c.input, c.id);
        }
        const u = m.usage;
        if (u)
          record(
            st,
            e.timestamp,
            [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens, u.output_tokens],
            m.model,
            { hour: u.cache_creation?.ephemeral_1h_input_tokens },
          );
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

    Object.assign(r, { models: Object.create(null), cost: 0, costs: [0, 0, 0, 0], unsplit: 0, unpriced: 0, reloads: 0, reasoned: false });
    // Hands tokens to one line of the bill. Every token lands on exactly one line.
    function give(cat, tokens, rate, act) {
      if (!(tokens > 0)) return;
      const row = (r.ledger[cat] ||= { tokens: 0, cost: 0, steps: 0, items: new Map() });
      row.tokens += tokens;
      row.cost += tokens * rate;
      row.steps++;
      if (!act) return;
      act.tokens += tokens;
      act.cost += tokens * rate;
      const item = row.items.get(act) || { act, tokens: 0, cost: 0 };
      item.tokens += tokens;
      item.cost += tokens * rate;
      row.items.set(act, item);
    }
    for (const st of steps.values()) {
      for (const a of st.calls) a.time = st.time || null;
      if (!st.counts) continue;
      const { time, counts, model, hour, priced, lane: l } = st;
      keys.forEach((key, i) => (r[key] += counts[i]));
      const total = counts.reduce((a, b) => a + b, 0),
        costs = price(model, counts, hour),
        // An unknown model can still carry the price its own client wrote down.
        cost = costs ? costs.reduce((a, b) => a + b, 0) : priced ?? null;
      const entry = (r.models[model || ''] ||= { total: 0, cost: 0, unpriced: 0 });
      entry.total += total;
      if (cost === null) {
        entry.unpriced += total;
        r.unpriced += total;
      } else {
        entry.cost += cost;
        r.cost += cost;
        if (costs) costs.forEach((n, i) => (r.costs[i] += n));
        else r.unsplit += cost;
      }
      r.events.push({ time, turn: st.turn, total, counts, costs, cost });
      r.records++;

      const [fresh, cached, write, output] = counts,
        taken = fresh + write,
        flat = (cost || 0) / total,
        inRate = costs ? (taken ? (costs[0] + costs[2]) / taken : 0) : flat,
        outRate = costs ? (output ? costs[3] / output : 0) : flat;
      give('carry', cached, costs ? (cached ? costs[1] / cached : 0) : flat);
      // New input: results of the last actions first, whatever is left is instructions and chat.
      const want = st.inputs.reduce((s, x) => s + x.size, 0),
        scale = want > taken ? taken / want : 1;
      for (const x of st.inputs) give(x.act ? x.act.cat : x.cat, x.size * scale, inRate, x.act);
      const rest = taken - want * scale,
        lost = l.prev && l.prev > 8000 && cached < l.prev * 0.5 && rest > l.prev * 0.5;
      if (lost) r.reloads++;
      give(lost ? 'reload' : 'setup', rest, inRate);
      l.prev = fresh + cached + write;
      // Output: reasoning when the log reports it, the rest by the size of what was written.
      const known = st.reason === null ? 0 : Math.min(st.reason, output);
      if (st.reason !== null) r.reasoned = true;
      give('think', known, outRate);
      const think = st.reason === null ? st.think : 0,
        weight = think + st.text + st.calls.reduce((s, a) => s + a.size, 0),
        unit = weight ? (output - known) / weight : 0;
      give('think', think * unit, outRate);
      give('talk', weight ? st.text * unit : output - known, outRate);
      for (const a of st.calls) {
        const gone = a.wrote ? a.scrapped / a.wrote : 0;
        give('scrap', a.size * unit * gone, outRate, a);
        give(a.cat, a.size * unit * (1 - gone), outRate, a);
      }
    }
    for (const row of Object.values(r.ledger)) row.items = [...row.items.values()].sort((a, b) => b.tokens - a.tokens);
    r.turns = turn;
    r.total = keys.reduce((sum, k) => sum + r[k], 0);
    return r;
  }

  /* ---------- what the bill is for ----------
     how: exact = counted by the log, share = split by size, so approximate. */
  const REASONS = {
    carry: { name: 'Carrying the conversation', group: 'context', why: 'The provider reused part of the input. This is not a tool call or an intentional read by the agent.' },
    setup: { name: 'Instructions and new messages', group: 'context', why: 'System prompt, tool list, your messages and its own last reply.' },
    reload: { name: 'Loading the context again', group: 'waste', why: 'New input grew while cache reads dropped. This may indicate a context reload.' },
    read: { name: 'Reading the project', group: 'work', why: 'Learning how your code is built before touching it.' },
    recheck: { name: 'Checking its own edits', group: 'work', why: 'Opening a file again after changing it.' },
    again: { name: 'Reading the same thing again', group: 'waste', why: 'The same read, with no edit in between.' },
    think: { name: 'Thinking', group: 'work', why: 'Reasoning and planning before the next move.' },
    write: { name: 'Writing code', group: 'work', why: 'The change you asked for.' },
    scrap: { name: 'Code it threw away', group: 'waste', why: 'It wrote these lines and deleted them later in the same log.' },
    check: { name: 'Tests and builds', group: 'work', why: 'Finding out whether the change works.' },
    fix: { name: 'Fixing what broke', group: 'fix', why: 'Reads and edits between a failure and the next success.' },
    retry: { name: 'Retry after a failure', group: 'waste', why: 'It ran a failed command again without editing anything.' },
    run: { name: 'Commands and other tools', group: 'work', why: 'Installs, git, web lookups, sub-agents.' },
    talk: { name: 'Talking to you', group: 'work', why: 'Explaining what it is doing.' },
  };
  function ledger(rows) {
    const out = {};
    for (const r of rows)
      for (const [k, v] of Object.entries(r.ledger || {})) {
        const row = (out[k] ||= { key: k, ...REASONS[k], tokens: 0, cost: 0, steps: 0, items: [] });
        row.tokens += v.tokens;
        row.cost += v.cost;
        row.steps += v.steps;
        row.items.push(...v.items);
      }
    const list = Object.values(out);
    for (const row of list) {
      row.items.sort((a, b) => b.tokens - a.tokens);
      row.how = row.key === 'carry' || (row.key === 'think' && rows.every((r) => !r.ledger?.think || r.reasoned)) ? 'exact' : 'share';
    }
    return list.sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
  }

  /* ---------- conclusions ----------
     title: what the log shows. maybe: a guess at the cause. rule: for the agent. tip: for you. */
  function findings(rows) {
    const list = [],
      acts = rows.flatMap((r) => r.acts || []),
      n = (x) => Math.round(x).toLocaleString('en-US'),
      times = (x) => (x === 2 ? 'twice' : x + ' times'),
      sum = (a, k) => a.reduce((s, x) => s + x[k], 0),
      top = (a) => a.reduce((x, y) => (y.nth > x.nth ? y : x)),
      what = (a) => (a.path ? shortPath(a.path) : a.label),
      add = (f) => list.push({ tokens: 0, cost: 0, acts: [], ...f });
    const again = acts.filter((a) => a.cat === 'again');
    if (again.length) {
      const a = top(again),
        same = again.filter((x) => x.label === a.label && x.path === a.path);
      add({
        id: 'again',
        title: a.path ? `It read ${what(a)} ${times(a.nth)}, with no edit in between.` : `It ran the same search ${times(a.nth)}: ${a.label}.`,
        short: a.path ? ['It read one file', times(a.nth)] : ['It ran one search', times(a.nth)],
        more: again.length > same.length ? `${n(again.length)} repeat reads in total.` : '',
        maybe: 'The agent may have needed a reminder or checked for an external change. The log cannot distinguish these.',
        rule: 'Do not open a file again unless it changed since you last read it.',
        tokens: sum(again, 'tokens'), cost: sum(again, 'cost'), acts: again,
      });
    }
    const edits = acts.filter((a) => a.wrote),
      wrote = sum(edits, 'wrote'),
      gone = sum(edits, 'scrapped');
    if (gone >= 5 && gone / wrote >= 0.1) {
      const pct = Math.round((100 * gone) / wrote),
        lost = edits.filter((a) => a.scrapped);
      add({
        id: 'scrap',
        title: `${pct}% of the code it wrote was deleted again.`,
        short: [pct + '% of its code', 'was thrown away', true],
        more: `${n(gone)} of ${n(wrote)} lines.`,
        maybe: 'It started building before the approach was settled.',
        rule: 'Before a change over 30 lines, describe the approach in three sentences and wait for my yes.',
        tokens: sum(rows.map((r) => r.ledger?.scrap || { tokens: 0 }), 'tokens'),
        cost: sum(rows.map((r) => r.ledger?.scrap || { cost: 0 }), 'cost'),
        acts: lost,
      });
    }
    const retry = acts.filter((a) => a.cat === 'retry');
    if (retry.length) {
      const a = top(retry);
      add({
        id: 'retry',
        title: `${a.label} failed, and it ran the same command ${a.nth === 2 ? 'once more' : a.nth - 1 + ' more times'}.`,
        short: ['It repeated a failed command', times(a.nth - 1).replace(/^1 times$/, 'once')],
        more: 'No edits in between.',
        maybe: 'It hoped the error was a fluke, or did not read it.',
        rule: 'If a command fails, change something before running it again. After two failures, stop and show me the error.',
        tokens: sum(retry, 'tokens'), cost: sum(retry, 'cost'), acts: retry,
      });
    }
    // Two sessions at the same time, on the same files.
    let best = null;
    const span = (r) => r.events.map((e) => Date.parse(e.time)).filter(Number.isFinite),
      seen = rows.map((r) => {
        const t = span(r);
        return { r, a: Math.min(...t), b: Math.max(...t), paths: new Map((r.acts || []).filter((x) => x.path && r.cwd).map((x) => [x.path, x])) };
      });
    for (let i = 0; i < seen.length; i++)
      for (let j = i + 1; j < seen.length; j++) {
        const x = seen[i], y = seen[j];
        if (!(x.a <= y.b && y.a <= x.b)) continue;
        const both = [...x.paths.keys()].filter((p) => y.paths.has(p));
        if (both.length > 1 && (!best || both.length > best.both.length)) best = { x, y, both };
      }
    if (best) {
      const shared = (best.y.r.acts || []).filter((a) => best.both.includes(a.path)),
        clash = best.both.filter((p) => [best.x, best.y].every((s) => s.r.acts.some((a) => a.kind === 'edit' && a.path === p)));
      add({
        id: 'twins',
        title: `Two agents worked through the same ${best.both.length} files at the same time.`,
        short: ['Two agents shared', best.both.length + ' files'],
        more: `${best.x.r.source} and ${best.y.r.source}: ${best.both.slice(0, 3).map(shortPath).join(', ')}.${clash.length ? ` Both edited ${shortPath(clash[0])}.` : ''}`,
        maybe: 'The job was split without saying who owns which files.',
        rule: 'Another agent may be working here. Stay inside the files I name.',
        tip: 'Give each agent its own folder.',
        tokens: sum(shared, 'tokens'), cost: sum(shared, 'cost'), acts: shared,
      });
    }
    const reloads = rows.reduce((s, r) => s + (r.reloads || 0), 0);
    if (reloads) {
      const row = rows.map((r) => r.ledger?.reload || { tokens: 0, cost: 0 });
      add({
        id: 'reload',
        title: `It loaded the whole conversation from scratch ${reloads === 1 ? 'once' : times(reloads)}.`,
        short: ['It reloaded everything', reloads === 1 ? 'once' : times(reloads)],
        more: `About ${n(sum(row, 'tokens'))} tokens at the full input price.`,
        maybe: 'A long pause, a model switch or changed instructions emptied the cache.',
        tip: 'Finish a task in one sitting, and start a new session for a new task.',
        tokens: sum(row, 'tokens'), cost: sum(row, 'cost'),
      });
    }
    const big = acts.filter((a) => a.out > 6000).sort((a, b) => b.out - a.out);
    if (big.length)
      add({
        id: 'dump',
        title: `One result was huge: ${big[0].label}, about ${n(big[0].out)} tokens.`,
        short: ['One result weighed', n(big[0].out) + ' tokens'],
        more: 'It stays in the conversation and is sent again on every later step.',
        maybe: 'It asked for everything because it did not know which part mattered.',
        rule: 'Keep command output short. Read line ranges, filter logs, show only failures.',
        tokens: sum(big, 'tokens'), cost: sum(big, 'cost'), acts: big,
      });
    for (const r of rows) {
      const a = r.acts || [],
        first = a.findIndex((x) => x.kind === 'edit'),
        lastEdit = a.findLastIndex((x) => x.kind === 'edit' && !x.failed),
        looked = first < 0 ? [] : a.slice(0, first).filter((x) => x.kind === 'read'),
        checks = a.filter((x) => x.check);
      if (looked.length >= 7 && !list.some((f) => f.id === 'lost'))
        add({
          id: 'lost',
          title: `It looked in ${looked.length} places before the first edit.`,
          short: ['It searched', looked.length + ' places'],
          more: `${r.source}.`,
          maybe: 'The request did not say where the code lives.',
          tip: 'Name the file or folder in your request.',
          tokens: sum(looked, 'tokens'), cost: sum(looked, 'cost'), acts: looked,
        });
      if (lastEdit >= 0 && !a.slice(lastEdit).some((x) => x.check) && !list.some((f) => f.id === 'blind'))
        add({
          id: 'blind',
          title: 'It stopped after an edit without running a test or a build.',
          short: ['It never checked', 'its last edit'],
          more: `${r.source}. Last edit: ${what(a[lastEdit])}.`,
          maybe: 'Nobody told it what done looks like.',
          rule: 'You are done only after the tests pass. Run them after your last edit and show me the result.',
          acts: [a[lastEdit]],
        });
      else if (checks.length && checks.at(-1).failed && !list.some((f) => f.id === 'red'))
        add({
          id: 'red',
          title: `The last check in the log failed: ${checks.at(-1).label}.`,
          short: ['It ended on', 'a failed check'],
          more: `${r.source}.`,
          maybe: 'It ran out of time, or decided the failure was not its fault.',
          rule: 'Never finish on a failing check without saying so in your first sentence.',
          acts: [checks.at(-1)],
        });
    }
    return list.sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
  }
  // A better request for the same job, built only from what happened.
  function rewrite(rows, found = findings(rows)) {
    const main = [...rows].sort((a, b) => b.total - a.total).find((r) => r.asks?.length);
    if (!main && !found.length) return '';
    const edited = main ? [...new Set(main.acts.filter((a) => a.kind === 'edit' && !a.failed).flatMap((a) => a.files || [a.path]).filter(Boolean))] : [],
      check = main?.acts.filter((a) => a.check).at(-1),
      home = main?.cwd ? main.cwd.replace(/[\\/]$/, '') + '/' : '',
      rules = [...new Set(found.map((f) => f.rule).filter(Boolean))].slice(0, 5);
    return [
      main ? main.asks[0].text : '',
      edited.length ? 'Work in: ' + edited.slice(0, 5).map((p) => (home && p.startsWith(home) ? p.slice(home.length) : p)).join(', ') : '',
      check ? 'Done when: ' + check.label + ' passes.' : '',
      rules.length ? 'Rules:\n' + rules.map((x) => '- ' + x).join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n\n');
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
    // Rows from an older CLI have no prices, so their tokens count as unpriced.
    const models = Object.create(null);
    for (const r of rows)
      for (const [k, v] of Object.entries(r.models || (r.total ? { '': { total: r.total, cost: 0, unpriced: r.total } } : {}))) {
        const e = (models[k] ||= { total: 0, cost: 0, unpriced: 0 });
        for (const f in e) e[f] += v[f];
      }
    return {
      ...metrics,
      tools,
      calls,
      models,
      cost: sum((r) => r.cost || 0),
      costs: keys.map((_, i) => sum((r) => r.costs?.[i] || 0)),
      unsplit: sum((r) => r.unsplit || 0),
      unpriced: sum((r) => r.unpriced ?? r.total),
    };
  }
  return { analyze, summarize, ledger, findings, rewrite, REASONS, grade, modelName, keys, kinds, RATES, PRICED_ON };
})();
if (typeof module !== 'undefined') module.exports = WhyReceipt;
