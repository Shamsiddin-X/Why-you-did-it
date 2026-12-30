# Why you did it

**Where did the tokens go?** Feed the receipt printer a Codex CLI, Claude Code or OpenCode log. Inspect the cost of context, find repeated reads and see what happened before a failed check.

[Try the sample](https://shamsiddin-x.github.io/Why-you-did-it/) · [Download ZIP](https://github.com/Shamsiddin-X/Why-you-did-it/archive/refs/heads/main.zip) · [Русский](README.ru.md) · [GPLv3](LICENSE)

![Example of the dashboard with synthetic sessions, a usage timeline and a printable token receipt](preview.webp)

## Start in a browser

Open **index.html** in a desktop browser. Everything needed for the sample and log analysis is embedded. No install or API key is required.

1. Try **Print receipt** on the synthetic sessions. Expand a line to inspect its breakdown. **Save photo** exports a PNG. Choose **Mock fine** for a second print format.
2. Choose **Feed it your logs** and load JSONL files or an OpenCode JSON export. Select a session under **Why it did it**.
3. Expand a category and click **Why this step?** to jump to the action. Brackets mark the selected step. F1, F2 and similar IDs refer to files within one session.

**Optional local model.** Download the [Qwen 2.5 0.5B Instruct Q4_K_M GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf?download=true) separately (491 MB). Select it under **Local AI**, choose English or Russian and click **Explain locally**. Reselect the file after reopening the page. CPU inference can take minutes. The model sees a short anonymized event summary. Its guesses can be wrong and never affect the numbers.

Raw logs can contain code, prompts and credentials. Use a downloaded copy offline. The dashboard can display private text. Check screenshots before sharing. JSON exports retain counts, model identifiers and timestamps.

## Start in a terminal

Use **Node.js 22.13+**. No package installation is required. Run these commands from the extracted project directory in PowerShell, Terminal or a Linux shell.

```sh
node cli.cjs
node cli.cjs --html --out receipt.html
node cli.cjs --all --json --out receipt.json
```

The first command looks for the latest session from each installed client. The second creates a self-contained interactive report. The CLI report keeps category totals and omits action details, file paths and prompt text. Load original logs in the browser for step analysis. The third includes all discovered sessions, which can use significant memory. Choose a new output name for each run.

To analyze only selected files, pass paths explicitly. Directories are searched recursively for JSONL files.

```sh
node cli.cjs rollout.jsonl claude.jsonl export.json
node cli.cjs --all --html --out history.html /path/to/opencode.db
```

| Client | Browser input | Default CLI discovery |
| --- | --- | --- |
| Codex CLI | Rollout JSONL with cumulative token counts | `~/.codex/sessions/` |
| Claude Code | Project JSONL with assistant usage | `~/.claude/projects/` |
| OpenCode | JSON export with messages, info and parts | `~/.local/share/opencode/opencode.db` |

On Windows, `~` means your user folder. CLI discovery honors `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `XDG_DATA_HOME` and `OPENCODE_DB`. For WSL, run the CLI inside the environment where the agent saved its logs. For OpenCode use a JSON session export if your SQLite schema differs. The CLI opens SQLite in read-only mode and queries only message and part data. Node may print an experimental SQLite warning.

## Interpreting results

The ledger allocates usage once across categories. A tilde marks an estimate. API costs use an embedded price snapshot or a client-reported amount for an unknown OpenCode model. A reported zero is preserved. N/A means missing price data and a trailing + means partial coverage. A lump sum cannot be split reliably by token type. Subscription charges and remaining quotas cannot be inferred.

- Codex counts increments in cumulative usage. Cached input is a subset of input. Reasoning is included in output.
- Claude Code uses the last usage per message ID, with event IDs as a fallback. Input, cache reads, cache writes and output are separate.
- OpenCode sums input, cache reads, cache writes, visible output and reasoning. Older versions can report different fields.
- A turn groups usage after a recorded user message. Unassigned usage can precede the first message. When timestamps are missing, the chart uses record order.
- Repeated reads match a tool and arguments since the last recognized write or other shell call. The parser cannot observe external changes. It detects common shell commands and explicit tool errors. A repeated check may be useful.
- Compare like workloads. Session volume and tool counts cannot establish productivity, wasted tokens, the cost of one command, billing or remaining subscription limits.

Use one complete log per session. Shared history, duplicated files, counter resets and partial logs can skew totals. Web imports are limited to 64 MiB per file. The CLI reads one file at a time into memory. Usage timestamps in exported JSON and HTML may reveal your schedule.

## Development

Edit `engine.js` and run `node sync-engine.cjs` to refresh the embedded parser. UI code and the offline runtime live in `index.html`. Run `npm test` to check parser parity, costs, private exports, CLI and SQLite. Use synthetic fixtures in issues.

Licensed under [GNU GPL version 3 only](LICENSE). See [third-party notices](THIRD_PARTY.txt).
