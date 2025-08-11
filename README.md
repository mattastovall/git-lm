# git-lm — AI‑powered commit message generator for Git

git-lm is a command-line tool that helps you automatically generate high-quality Git commit messages using a Large Language Model (LLM). It captures your Git diff, sends it to a configurable LLM API, receives a suggested commit message (subject + body), and then either prints it or commits on your behalf.

- Save time writing commit messages
- Maintain a consistent, readable commit style
- Optionally follow Conventional Commits for semantic versioning

## Features

- Git diff capture
  - Works on staged changes (default).
  - Or stage all changes first with `--all`.
  - Warns if there are no changes to commit.

- Diff size management
  - Truncates large diffs before sending to the LLM to control token usage (default ~180KB, configurable via `--max-bytes`).
  - Includes a notice to the LLM when truncation occurs.

- LLM request
  - Configurable endpoint and API key via environment variables:
    - `LLM_ENDPOINT` — OpenAI-compatible Chat Completions endpoint URL
    - `LLM_API_KEY` — API key for authentication
    - `MODEL` — Model name (optional; default: `gpt-4o-mini`)
  - Sends diff and contextual info (branch name, repo name).
  - Instructs the LLM to return strict JSON: `{"subject": "...", "body": "..."}`.

- Commit formatting
  - Subject: <= 72 characters, sentence case, no trailing period.
  - Body: wrapped at ~72 characters per line.
  - If the LLM returns a Conventional Commit subject (e.g., `feat(ui): ...`), the tool preserves it and does not force sentence case on the type/scope.

- Commit execution
  - By default, runs `git commit -m "<subject>" -m "<body>"`.
  - `--dry` for preview only (no commit).

## Requirements

- Node.js 18 or newer (uses native `fetch`).
- Git installed and accessible from your shell.
- An OpenAI-compatible Chat Completions API endpoint and API key.

## Installation

Use directly with `npx` once published:

- npm: `npx git-lm`
- pnpm: `pnpm dlx git-lm`
- yarn: `yarn dlx git-lm`

Local development (from this repository):

- Option A: run via Node
  - `node ./git-lm/bin/git-lm.js --staged`
- Option B: link globally
  - In the repo root: `npm install` (to install dependencies)
  - Then: `npm link`
  - Now you can run: `git-lm --staged`

This package is an ES module (`"type": "module"`).

## Quick Start

1) Configure environment variables (examples below).
2) Stage your changes (or use `--all`).
3) Run the CLI.

Examples:
- Commit staged changes with AI:
  - `npx git-lm --staged`
- Stage all changes and commit:
  - `npx git-lm --all`
- Preview without committing:
  - `npx git-lm --staged --dry`
- Override max diff size:
  - `npx git-lm --staged --max-bytes 100000`

## Environment Variables

The CLI requires two environment variables:

- `LLM_ENDPOINT` — OpenAI-compatible Chat Completions endpoint
  - Example (OpenAI): `https://api.openai.com/v1/chat/completions`
  - Example (self-hosted): your reverse proxy URL for a chat-completions-compatible server
- `LLM_API_KEY` — API key string for the endpoint

Optional:

- `MODEL` — defaults to `gpt-4o-mini`

These must be present in the environment of the process running `git-lm`.

### Set environment variables (PowerShell)

Because the default shell on Windows is PowerShell, here are examples that work in pwsh:

- Set for the current session:
  - `$env:LLM_ENDPOINT = "https://api.openai.com/v1/chat/completions"`
  - `$env:LLM_API_KEY  = "<your_api_key_here>"`
  - `$env:MODEL        = "gpt-4o-mini"`

- Set inline for a single command:
  - `$env:LLM_ENDPOINT="https://api.openai.com/v1/chat/completions"; $env:LLM_API_KEY="<your_api_key_here>"; npx git-lm --staged --dry`

### Set environment variables (bash/zsh)

- `export LLM_ENDPOINT="https://api.openai.com/v1/chat/completions"`
- `export LLM_API_KEY="<your_api_key_here>"`
- `export MODEL="gpt-4o-mini"`

Then run: `npx git-lm --staged`

## How it works

1. Validates you are in a Git repository.
2. If `--all` is provided, runs `git add -A`.
3. Verifies there are staged changes.
4. Captures the staged diff via `git diff --staged`.
5. Truncates the diff if it exceeds `--max-bytes` (default ~180KB).
6. Builds a prompt including branch name, repo name, and the diff.
7. Calls your configured LLM endpoint with a Chat Completions request:
   - Sends a system prompt and a user message.
   - Requests JSON output for `{"subject": "...", "body": "..."}`.
8. Parses the LLM response and validates/normalizes the subject/body:
   - Subject: sentence case and no trailing period (unless it’s already in Conventional Commit format).
   - Body: wrapped at ~72 characters per line.
9. If `--dry`, prints the proposed message.
10. Otherwise, runs `git commit -m "<subject>" -m "<body>"`.

## CLI

Flags:
- `--staged` — Use staged changes (default).
- `--all` — Stage all changes (git add -A), then use the staged diff.
- `--dry` — Preview the proposed message without committing.
- `--max-bytes <n>` — Override the maximum diff bytes sent to the LLM.

Help:
- `git-lm --help`

## Example prompt and response

The tool crafts something like:

Rules:
- Output strict JSON: {"subject": "...", "body": "..."}
- Subject: <= 72 chars, sentence case, no trailing period
- Body: explain why and what, wrap ~72 chars per line

Branch: feature/api-endpoint
Repo: my-repo

Diff:
<git diff --staged output here>

Example LLM output:

{
  "subject": "feat(api): add POST /users endpoint",
  "body": "Implemented POST /users endpoint for account creation.\n\n- Accepts JSON body with username and email\n- Returns 201 Created with user ID\n- Added unit tests for validation rules"
}

## Conventional Commits

- If your model is prompted or configured to follow Conventional Commits, it can return subjects like:
  - `feat(parser): add support for custom config`
- When the subject matches Conventional Commits, the tool preserves it and does not apply sentence-casing to the type/scope portion.

## Security and privacy

- The tool sends your staged Git diff and lightweight context (branch name, repo name) to the configured LLM endpoint.
- Ensure you are comfortable sharing this data with your LLM provider.
- Keep your `LLM_API_KEY` secret. Prefer environment variables or a secure secret manager.

## Troubleshooting

- “Not inside a Git repository.”
  - Run the command within a Git repo.
- “No staged changes to commit.”
  - Stage files with `git add` or use `--all`.
- “LLM_ENDPOINT is required” / “LLM_API_KEY is required”
  - Ensure the environment variables are set in the same shell session.
- Commit fails with hooks
  - Your repository may have pre-commit/commit-msg hooks. Fix any issues reported by hooks or use `--no-verify` (not recommended unless you know the implications).
- Large diffs
  - The diff is truncated at the byte limit (default ~180KB). Increase via `--max-bytes`, or commit in smaller chunks.
- LLM returns non-JSON
  - The tool tries to parse fenced JSON or the first JSON object in the response. If your endpoint ignores the JSON instruction, consider enabling “JSON mode” (OpenAI-compatible `response_format: { type: "json_object" }`) or adjust your model/endpoint.
- Network/proxy issues
  - Verify your endpoint URL, API key, and proxy settings.

## Exit codes

- `0` on success.
- `1` on errors (e.g., not in a Git repo, no staged changes, missing env vars, LLM/commit failure).

## Development

- Install deps: `npm install`
- Run locally:
  - `node ./git-lm/bin/git-lm.js --staged --dry`
- Linting/formatting: not configured; feel free to add your preferred tools.
- This project uses:
  - Node 18+ (ESM)
  - `execa` for Git commands
  - Native `fetch` for HTTP

## License

MIT