# Who you did it

A local token receipt for Codex CLI and Claude Code. Compare sessions, inspect cache usage and spot repeated reads or failed tool calls. Runs from one HTML file with no installation, API key or server.

## Try it

1. Download the repository and open `index.html` in a browser. The initial report uses synthetic sample data.
2. Select **Open logs** or drag in one JSONL file per session. Common locations are `~/.codex/sessions/` and `~/.claude/projects/`. On Windows, start from your user folder.
3. Expand a row under **Per log** to compare activity. Rows follow selection order.
4. Choose **Save receipt** for an aggregate JSON report. File names, source code, command text and conversation text are excluded.

Keep raw logs private. They can contain prompts, credentials and source code. Files are read locally in memory, up to 64 MiB each. The page has no external dependencies and its content security policy disables network connections.

## How to read a receipt

- **Codex** uses the highest cumulative input plus output snapshot in each log. Cached input is part of input. Reasoning is already part of output. Use one complete session per file, as overlapping exports, forks and counter resets can distort totals.
- **Claude Code** uses the last usage record per assistant message ID within a file. Input, cache reads, cache writes and output are separate. Without an ID the fallback is an event UUID or a unique record.
- **Review signals** flag matching read arguments since the last detected edit or unclassified shell action. They do not compare output or prove wasted work. Errors include explicit Claude tool failures and common Codex exit-code messages.
- **Coverage** depends on log format. Unknown events are ignored. Missing usage is shown as unavailable. Shell classification recognizes a limited set of commands. Nested commands and shell wrappers may fall under other shell activity.

A receipt measures recorded token volume and activity. It cannot determine subscription charges, remaining quota, or exact token costs for individual commands. Compare recordings with the same scope.

## Development

Run `node --test test.mjs` with Node.js 22+ for the parser and simulated UI checks. Use synthetic fixtures when reporting bugs. The app itself only needs a browser.
