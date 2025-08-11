Project Name
git-lm — AI-powered commit message generator for Git

Description
git-lm is a command-line tool that helps developers automatically generate high-quality Git commit messages using a Large Language Model (LLM). The tool captures changes from the current Git repository, sends them to an LLM via a configurable API endpoint, receives a suggested commit message, and optionally commits the changes.

It’s designed to be run with:

bash
Copy
Edit
npx git-lm
or

bash
Copy
Edit
git-lm --staged
The goal:

Save time writing commit messages

Maintain a consistent, readable commit style

Optionally follow Conventional Commits for semantic versioning

Core Features
Git Diff Capture

Can operate on staged changes only (git diff --staged) or all unstaged changes (--all flag, which stages changes first).

Detects and warns if there are no changes to commit.

Diff Size Management

For large diffs, truncates the diff before sending to the LLM (to prevent token overuse).

Optionally could summarize before sending.

LLM Request

Configurable endpoint and API key via environment variables:

LLM_ENDPOINT — URL of LLM API (OpenAI-compatible or custom)

LLM_API_KEY — API key for authentication

MODEL — model name (optional, default is "gpt-4o-mini" or similar)

Sends the diff and contextual info (branch name, repo name) to the LLM.

Prompts the LLM to output strict JSON:

json
Copy
Edit
{
  "subject": "feat(parser): add support for custom config",
  "body": "Added parser support for loading custom config files.\n\n- Supports YAML and JSON formats\n- Added tests for config parsing"
}
Commit Message Formatting

Ensures subject line ≤72 characters, sentence case, no trailing period.

Wraps body at ~72 characters per line.

Commit Execution

By default, commits directly with the suggested message.

Supports --dry mode to preview without committing.

Uses git commit -m "<subject>" -m "<body>".

CLI Flags

--staged — only use staged changes (default).

--all — stage all changes before diff.

--dry — show the proposed message without committing.

--max-bytes <n> — override max diff size for LLM.

Directory Structure
pgsql
Copy
Edit
git-lm/
├─ bin/
│  └─ git-lm.js        # CLI entrypoint (launcher)
├─ src/
│  └─ index.js         # Main CLI logic (diff capture, API call, commit)
├─ package.json
└─ README.md
bin/git-lm.js
A thin wrapper that just loads the CLI logic:

js
Copy
Edit
#!/usr/bin/env node
import("../src/index.js");
src/index.js — Main Logic Outline
Imports

execa for running Git commands.

fetch (built-in in Node ≥18).

fs only if needed for temp commit message files.

Utility functions

sh(cmd, ...args) to run shell commands and return stdout.

wrapText(text, width) to wrap commit body text.

Process CLI arguments

Check for --dry, --all, --staged.

Determine diff source.

Check Git repo & status

Exit if not in a Git repo.

Exit if no changes.

Get diff

If --all, run git add -A.

Run git diff --staged.

Trim/truncate diff if needed

Default max ~180KB (configurable via --max-bytes).

Prepare LLM prompt

Include branch name, optional repo name.

Include full/truncated diff.

Ask for JSON-formatted {subject, body}.

Send request to LLM API

Use LLM_ENDPOINT and LLM_API_KEY.

Parse JSON response.

Format commit message

Validate subject/body rules.

Wrap body lines to ~72 chars.

Commit or preview

If --dry, print message and exit.

Else, run:

bash
Copy
Edit
git commit -m "<subject>" -m "<body>"
Environment Variables
LLM_ENDPOINT — API endpoint for the LLM (required)

LLM_API_KEY — API key for the endpoint (required)

MODEL — LLM model name (optional, default set in code)

Example Usage
bash
Copy
Edit
# Commit staged changes with AI-written message
npx git-lm --staged

# Stage all changes and commit
npx git-lm --all

# Preview commit message without committing
npx git-lm --staged --dry

# Override max diff size
npx git-lm --staged --max-bytes 100000
Example Prompt to LLM
text
Copy
Edit
You are an expert at writing clear, concise Git commit messages.

Rules:
- Output strict JSON: {"subject": "...", "body": "..."}
- Subject: <= 72 chars, sentence case, no trailing period
- Body: explain why and what, wrap ~72 chars per line

Branch: feature/api-endpoint

Diff:
<full or truncated git diff here>
Example LLM Output
json
Copy
Edit
{
  "subject": "feat(api): add POST /users endpoint",
  "body": "Implemented POST /users endpoint for account creation.\n\n- Accepts JSON body with username and email\n- Returns 201 Created with user ID\n- Added unit tests for validation rules"
}
Do you want me to now write the actual src/index.js file from these specs so you could literally drop it in and run npx git-lm? That way, this spec becomes a complete working MVP.









Ask ChatGPT
