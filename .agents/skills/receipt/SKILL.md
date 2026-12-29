---
name: receipt
description: Generate a local itemized token and API cost receipt when the user explicitly asks for a Codex session receipt.
---

Run `node receipt.mjs` from this repository's root. If the user explicitly supplied a JSONL path, pass it as a single quoted argument instead. Do not inspect raw logs, choose another thread, install packages, or upload the report.

Show the printed rows and total in the user's language. Link the generated local HTML for print and PNG. Explain that the amounts estimate standard short-context API usage. The last active request may have no recorded usage yet. If the current session cannot be located, ask for a local JSONL path. If pricing is unknown, leave it unavailable and mention the manual rate selector.
