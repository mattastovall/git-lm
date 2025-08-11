import { execa } from "execa";

// --------- Utilities ---------

async function sh(cmd, args = [], opts = {}) {
  const proc = await execa(cmd, args, { ...opts });
  return (proc.stdout || "").trim();
}

function isConventionalCommit(subject) {
  return /^([a-z]+)(\([\w\-\s\/\.]+\))?:\s/.test(subject);
}

function sentenceCase(s) {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function sanitizeSubject(subject, maxLen = 72) {
  let s = (subject || "").replace(/\r?\n/g, " ").trim();

  // If conventional-commit style, don't force sentence case on the entire subject
  // to avoid breaking "feat(scope): ..." etc. We'll only trim and length-limit.
  if (!isConventionalCommit(s)) {
    s = sentenceCase(s);
  }

  // Remove trailing period
  s = s.replace(/\.\s*$/, "");

  // Enforce max length
  if (s.length > maxLen) {
    s = s.slice(0, maxLen).trim();
    // remove trailing punctuation that might end up at cut boundary
    s = s.replace(/[,:;.\-–—]$/, "");
  }
  return s;
}

function wrapText(text, width = 72) {
  if (!text) return "";
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out = [];

  const isBulleted = (line) => /^\s*([-*+]\s+|\d+\.\s+)/.test(line);

  for (const line of lines) {
    if (!line.trim()) {
      out.push("");
      continue;
    }

    if (isBulleted(line)) {
      // Preserve bullet prefix and wrap the remainder with indent
      const match = line.match(/^(\s*([-*+]\s+|\d+\.\s+))(.*)$/);
      if (!match) {
        out.push(line);
        continue;
      }
      const bullet = match[1];
      const content = match[3].trim();
      const wrapped = wrapParagraph(content, width - bullet.length);
      if (wrapped.length === 0) {
        out.push(bullet.trim());
      } else {
        out.push(`${bullet}${wrapped[0]}`);
        for (let i = 1; i < wrapped.length; i++) {
          out.push(" ".repeat(bullet.length) + wrapped[i]);
        }
      }
    } else {
      const wrapped = wrapParagraph(line.trim(), width);
      out.push(...wrapped);
    }
  }

  return out.join("\n");
}

function wrapParagraph(paragraph, width) {
  const words = paragraph.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const w of words) {
    if (current.length === 0) {
      if (w.length <= width) {
        current = w;
      } else {
        // Hard-break very long single words
        const chunks = chunkString(w, width);
        lines.push(...chunks.slice(0, -1));
        current = chunks[chunks.length - 1];
      }
    } else if (current.length + 1 + w.length <= width) {
      current += " " + w;
    } else {
      lines.push(current);
      if (w.length <= width) {
        current = w;
      } else {
        const chunks = chunkString(w, width);
        lines.push(...chunks.slice(0, -1));
        current = chunks[chunks.length - 1];
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function chunkString(str, size) {
  const chunks = [];
  for (let i = 0; i < str.length; i += size) {
    chunks.push(str.slice(i, i + size));
  }
  return chunks;
}

function truncateUtf8Bytes(str, maxBytes) {
  const buf = Buffer.from(str, "utf8");
  if (buf.length <= maxBytes) return { text: str, truncated: false };
  const sliced = buf.slice(0, maxBytes);
  return { text: sliced.toString("utf8"), truncated: true };
}

function printUsage() {
  const msg = `
git-lm — AI-powered commit message generator for Git

Usage:
  npx git-lm [--staged] [--all] [--dry] [--max-bytes <n>]

Flags:
  --staged         Use staged changes only (default)
  --all            Stage all changes (git add -A) then use staged diff
  --dry            Preview the suggested commit message without committing
  --max-bytes <n>  Override max diff bytes sent to LLM (default: 184320)

Environment:
  LLM_ENDPOINT     URL of LLM API (OpenAI-compatible or custom) [required]
  LLM_API_KEY      API key for authentication [required]
  MODEL            Model name (default: "gpt-4o-mini")
`.trim();
  console.log(msg);
}

// --------- LLM Integration ---------

async function callLLM({ endpoint, apiKey, model, systemPrompt, userPrompt }) {
  const headers = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  const body = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0,
    // Many OpenAI-compatible endpoints support response_format for JSON
    response_format: { type: "json_object" },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  let data;
  let text;
  try {
    data = await res.json();
  } catch {
    // If it's not JSON, try to get text
    text = await res.text();
    throw new Error(
      `LLM endpoint returned non-JSON response (status ${res.status}): ${text?.slice(
        0,
        500,
      )}`,
    );
  }

  if (!res.ok) {
    const detail =
      typeof data === "object"
        ? JSON.stringify(data).slice(0, 1000)
        : String(data);
    throw new Error(`LLM endpoint error (status ${res.status}): ${detail}`);
  }

  // Try common shapes
  let content = null;
  if (Array.isArray(data?.choices) && data.choices.length > 0) {
    const choice = data.choices[0];
    if (choice?.message?.content) {
      content = choice.message.content;
    } else if (choice?.text) {
      content = choice.text;
    }
  } else if (typeof data?.message?.content === "string") {
    content = data.message.content;
  } else if (typeof data?.content === "string") {
    content = data.content;
  }

  if (!content) {
    // As a fallback, stringify entire response
    content = JSON.stringify(data);
  }

  return String(content);
}

function extractCommitJson(text) {
  // Try fenced code block ```json ... ```
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    const fenced = fence[1].trim();
    const parsed = safeParseJson(fenced);
    if (parsed) return parsed;
  }

  // Try to find first JSON object in the text
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    const candidate = text.slice(firstBrace, lastBrace + 1);
    const parsed = safeParseJson(candidate);
    if (parsed) return parsed;
  }

  // Finally, try to parse the whole thing as JSON
  const parsed = safeParseJson(text);
  if (parsed) return parsed;

  throw new Error("Failed to parse JSON commit message from LLM response.");
}

function safeParseJson(s) {
  try {
    const parsed = JSON.parse(s);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // ignore
  }
  return null;
}

// --------- Git Helpers ---------

async function ensureInGitRepo() {
  try {
    const inside = await sh("git", ["rev-parse", "--is-inside-work-tree"]);
    if (inside !== "true") {
      throw new Error("Not inside a Git repository.");
    }
  } catch (err) {
    throw new Error("Not inside a Git repository.");
  }
}

async function getBranchName() {
  try {
    return await sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  } catch {
    return "unknown";
  }
}

async function getRepoName() {
  try {
    const top = await sh("git", ["rev-parse", "--show-toplevel"]);
    const parts = top.split(/[\\/]/);
    return parts[parts.length - 1] || "repo";
  } catch {
    return "repo";
  }
}

async function getStagedDiff() {
  return await sh("git", ["diff", "--staged"]);
}

async function getStagedNames() {
  const out = await sh("git", ["diff", "--staged", "--name-only"]);
  return out ? out.split("\n").filter(Boolean) : [];
}

// --------- Main ---------

async function main() {
  const argv = process.argv.slice(2);
  const opts = {
    staged: true,
    all: false,
    dry: false,
    maxBytes: 180 * 1024, // ~180KB default
  };

  // Parse args
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      printUsage();
      process.exit(0);
    } else if (a === "--staged") {
      opts.staged = true;
    } else if (a === "--all") {
      opts.all = true;
      opts.staged = true;
    } else if (a === "--dry") {
      opts.dry = true;
    } else if (a === "--max-bytes") {
      const v = argv[i + 1];
      if (!v || v.startsWith("-")) {
        throw new Error("--max-bytes requires a numeric value");
      }
      const n = parseInt(v, 10);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error("--max-bytes value must be a positive integer");
      }
      opts.maxBytes = n;
      i++;
    } else if (a.startsWith("--max-bytes=")) {
      const v = a.split("=")[1];
      const n = parseInt(v, 10);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error("--max-bytes value must be a positive integer");
      }
      opts.maxBytes = n;
    } else {
      console.warn(`Unknown argument: ${a}`);
    }
  }

  // Validate env
  const endpoint = process.env.LLM_ENDPOINT;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.MODEL || "gpt-4o-mini";

  if (!endpoint) {
    throw new Error(
      "LLM_ENDPOINT is required. Set it to your OpenAI-compatible chat completions endpoint.",
    );
  }
  if (!apiKey) {
    throw new Error(
      "LLM_API_KEY is required. Set it to your API key for the LLM endpoint.",
    );
  }

  // Check in git repo
  await ensureInGitRepo();

  // If --all, stage everything
  if (opts.all) {
    await execa("git", ["add", "-A"]);
  }

  // Ensure there are staged changes
  const names = await getStagedNames();
  if (names.length === 0) {
    console.log(
      "No staged changes to commit. Use --all to stage everything or stage files manually.",
    );
    process.exit(1);
  }

  // Get diff
  let diff = await getStagedDiff();
  if (!diff.trim()) {
    console.log("No changes to commit after staging.");
    process.exit(1);
  }

  // Truncate diff if necessary
  const { text: diffForLLM, truncated } = truncateUtf8Bytes(
    diff,
    opts.maxBytes,
  );

  const branch = await getBranchName();
  const repo = await getRepoName();

  const systemPrompt =
    "You are an expert at writing clear, concise Git commit messages.";
  const rules = [
    'Output strict JSON: {"subject": "...", "body": "..."}',
    "Subject: <= 72 chars, sentence case, no trailing period",
    "Body: explain why and what, wrap ~72 chars per line",
  ];
  const userPrompt =
    `Rules:\n- ${rules.join("\n- ")}\n\n` +
    `Branch: ${branch}\n` +
    `Repo: ${repo}\n\n` +
    `Diff:\n${diffForLLM}` +
    (truncated ? `\n\n[Diff truncated to ${opts.maxBytes} bytes]` : "");

  // Call LLM
  const responseText = await callLLM({
    endpoint,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
  });

  // Parse response JSON
  const parsed = extractCommitJson(responseText);
  let subject = sanitizeSubject(parsed.subject || "");
  let body = typeof parsed.body === "string" ? parsed.body : "";

  // Final formatting: wrap body
  body = wrapText(body, 72);

  // Output or commit
  if (opts.dry) {
    console.log("Dry run: proposed commit message\n");
    console.log(subject);
    if (body.trim()) {
      console.log("\n" + body);
    }
    process.exit(0);
  } else {
    // Commit with execa, using -m subject -m body
    const args = ["commit", "-m", subject];
    if (body.trim()) {
      args.push("-m", body);
    }
    try {
      const { stdout } = await execa("git", args, { stdio: "pipe" });
      if (stdout) console.log(stdout);
    } catch (err) {
      // Print stderr if available
      if (err && err.stderr) {
        console.error(String(err.stderr));
      }
      throw new Error("git commit failed.");
    }
  }
}

// --------- Entrypoint ---------

(async () => {
  try {
    await main();
  } catch (err) {
    console.error(err?.message || String(err));
    process.exit(1);
  }
})();
