# Why you did it

**Where did the tokens go?** Compare Codex CLI, Claude Code and OpenCode sessions in one local dashboard. Find your largest turns, inspect cache usage and save a receipt you can share without sharing the conversation.

[Try the sample](https://shamsiddin-x.github.io/Why-you-did-it/) · [Download ZIP](https://github.com/Shamsiddin-X/Why-you-did-it/archive/refs/heads/main.zip) · [Русский](README.ru.md) · [GPLv3](LICENSE)

![Example of the dashboard with synthetic sessions, a usage timeline and a printable token receipt](preview.webp)

## Start in a browser

Extract the ZIP and open **index.html** next to engine.js and ui.js. The sample uses synthetic data. Choose **Open logs** to select multiple files at once. Use the session menu to isolate one receipt. Expand a session to compare turns.

- **PNG** produces a shareable receipt with aggregate counts.
- **JSON** includes totals, numbered turns and usage timestamps.
- For private projects, use the downloaded copy offline. No server, account or API key is needed. Keep your raw logs and database private.

## Start in a terminal

Use **Node.js 22.13+**. No package installation is required. Run these commands from the extracted project directory in PowerShell, Terminal or a Linux shell.

```sh
node cli.cjs
node cli.cjs --html --out receipt.html
node cli.cjs --all --json --out receipt.json
```

The first command looks for the latest session from each installed client. The second creates a self-contained interactive report. Open it in your browser. The third includes all discovered sessions, which can use significant memory. Choose a new output name for each run.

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

- Codex counts increments in cumulative usage. Cached input is a subset of input. Reasoning is included in output.
- Claude Code uses the last usage per message ID, with event IDs as a fallback. Input, cache reads, cache writes and output are separate.
- OpenCode sums input, cache reads, cache writes, visible output and reasoning. Older versions can report different fields.
- A turn groups usage after a recorded user message. Unassigned usage can precede the first message. When timestamps are missing, the chart uses record order.
- Repeated reads match a tool and arguments since the last recognized write or other shell call. The parser cannot observe external changes. It detects common shell commands and explicit tool errors. A repeated check may be useful.
- Compare like workloads. Session volume and tool counts cannot establish productivity, wasted tokens, the cost of one command, billing or remaining subscription limits.

Use one complete log per session. Shared history, duplicated files, counter resets and partial logs can skew totals. Web imports are limited to 64 MiB per file. The CLI reads one file at a time into memory. Usage timestamps in exported JSON and HTML may reveal your schedule.

## Development

Run `node --test test.mjs` for parser, CLI and SQLite tests. Use synthetic data when reporting bugs. The browser and CLI share engine.js. The dashboard is implemented in ui.js and index.html.

Licensed under [GNU GPL version 3 only](LICENSE).
